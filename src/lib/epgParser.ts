import zlib from "node:zlib";

export interface ParsedEpgProgram {
  channelTvgId: string;
  title: string;
  description: string;
  category: string;
  startTs: number;
  endTs: number;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/**
 * Converte timestamp XMLTV ("20261230180000 -0300" ou "20261230210000 +0000") em Unix ms.
 */
export function parseXmltvTimestamp(raw: string): number | null {
  const m = raw
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/);
  if (!m) return null;

  const [, y, mo, d, h, mi, s, sign, offH, offM] = m;
  const isoOffset =
    sign && offH && offM ? `${sign}${offH}:${offM}` : "Z";
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${isoOffset}`;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : null;
}

function extractTagText(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = block.match(re);
  if (!match) return "";
  return decodeXmlEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim());
}

function extractAttr(tagOpen: string, attr: string): string {
  const re = new RegExp(`${attr}=["']([^"']+)["']`, "i");
  return decodeXmlEntities(tagOpen.match(re)?.[1] ?? "");
}

/**
 * Faz parse rápido de XMLTV (streaming-friendly por blocos <programme>)
 * filtrando para janela útil de -4h até +36h para manter o SQLite ultrarrápido.
 */
export function parseXmltvContent(xmlText: string): {
  programs: ParsedEpgProgram[];
  channelDisplayMap: Record<string, string>;
  totalScanned: number;
} {
  const now = Date.now();
  const windowStart = now - 4 * 60 * 60 * 1000;
  const windowEnd = now + 36 * 60 * 60 * 1000;

  const channelDisplayMap: Record<string, string> = {};
  const chRegex = /<channel\s+[^>]*id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/channel>/gi;
  let chMatch: RegExpExecArray | null;
  while ((chMatch = chRegex.exec(xmlText)) !== null) {
    const id = decodeXmlEntities(chMatch[1]).trim();
    const displayName = extractTagText(chMatch[2], "display-name");
    if (id && displayName) {
      channelDisplayMap[id.toLowerCase()] = displayName;
    }
  }

  const programs: ParsedEpgProgram[] = [];
  let totalScanned = 0;

  const progRegex = /<programme\s+([^>]*)>([\s\S]*?)<\/programme>/gi;
  let match: RegExpExecArray | null;

  while ((match = progRegex.exec(xmlText)) !== null) {
    totalScanned++;
    const attrs = match[1];
    const body = match[2];

    const channelTvgId = extractAttr(attrs, "channel").trim();
    const startRaw = extractAttr(attrs, "start");
    const stopRaw = extractAttr(attrs, "stop");

    if (!channelTvgId || !startRaw || !stopRaw) continue;

    const startTs = parseXmltvTimestamp(startRaw);
    const endTs = parseXmltvTimestamp(stopRaw);
    if (!startTs || !endTs || endTs <= startTs) continue;

    // Mantém somente programas relevantes na janela atual (-4h .. +36h)
    if (endTs < windowStart || startTs > windowEnd) continue;

    const title = extractTagText(body, "title");
    if (!title) continue;

    const description =
      extractTagText(body, "desc") || "Sem sinopse disponível no guia XMLTV.";
    const category = extractTagText(body, "category") || "TV ao Vivo";

    programs.push({
      channelTvgId,
      title,
      description,
      category,
      startTs,
      endTs,
    });
  }

  return { programs, channelDisplayMap, totalScanned };
}

/**
 * Baixa um guia XMLTV (.xml ou .xml.gz) server-side e descomprime automaticamente se for gzip.
 */
export async function fetchAndParseXmltvUrl(epgUrl: string) {
  const parsedUrl = new URL(epgUrl.trim());
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("A URL do EPG precisa começar com http:// ou https://");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(parsedUrl.toString(), {
      headers: {
        "User-Agent": "LuminaTV/1.0 (XMLTV EPG Sync)",
        Accept: "application/xml, text/xml, application/gzip, */*",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Servidor de EPG retornou HTTP ${res.status}`);
    }

    const buf = Buffer.from(await res.arrayBuffer());
    const isGzip =
      (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) ||
      epgUrl.toLowerCase().endsWith(".gz");

    const xmlText = isGzip
      ? zlib.gunzipSync(buf).toString("utf8")
      : buf.toString("utf8");

    return parseXmltvContent(xmlText);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gera um XMLTV válido em tempo real (horários ancorados no relógio atual)
 * para testar a sincronização EPG imediatamente sem depender de link externo.
 */
export function buildSampleXmltvForNow(): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (date: Date) =>
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
      date.getUTCHours()
    )}${pad(date.getUTCMinutes())}00 +0000`;

  const now = Date.now();
  const slot = (offsetMin: number) => new Date(now + offsetMin * 60 * 1000);

  return `<?xml version="1.0" encoding="UTF-8"?>
<tv generator-info-name="Lumina TV XMLTV Demo">
  <channel id="open.cinema"><display-name>Open Cinema 4K (Mux Test)</display-name></channel>
  <channel id="ch-101"><display-name>Lumina Cinema 4K</display-name></channel>
  <channel id="ch-102"><display-name>Arena Sport Ultra</display-name></channel>
  <channel id="ch-103"><display-name>Pulse News 24h</display-name></channel>

  <programme start="${fmt(slot(-35))}" stop="${fmt(slot(55))}" channel="ch-101">
    <title lang="pt">Sessão 4K XMLTV: Sintel Remasterizado</title>
    <desc lang="pt">Programação sincronizada ao vivo via XMLTV real com horários calculados pelo relógio do servidor.</desc>
    <category>Cinema</category>
  </programme>
  <programme start="${fmt(slot(55))}" stop="${fmt(slot(145))}" channel="ch-101">
    <title lang="pt">Especial Making Of: Cinema Aberto</title>
    <desc lang="pt">Bastidores da produção de curtas em 4K HDR da Blender Foundation.</desc>
    <category>Documentário</category>
  </programme>
  <programme start="${fmt(slot(145))}" stop="${fmt(slot(240))}" channel="ch-101">
    <title lang="pt">Maratona Sci-Fi: Tears of Steel</title>
    <desc lang="pt">Ficção científica em Amsterdã com efeitos visuais abertos.</desc>
    <category>Ficção Científica</category>
  </programme>

  <programme start="${fmt(slot(-20))}" stop="${fmt(slot(70))}" channel="ch-102">
    <title lang="pt">Ao Vivo XMLTV: Grande Final Continental</title>
    <desc lang="pt">Transmissão esportiva com grade EPG atualizada em tempo real pelo parser XMLTV.</desc>
    <category>Esportes</category>
  </programme>
  <programme start="${fmt(slot(70))}" stop="${fmt(slot(150))}" channel="ch-102">
    <title lang="pt">Análise Tática &amp; Pós-Jogo</title>
    <desc lang="pt">Estatísticas, lances decisivos e entrevistas no estúdio.</desc>
    <category>Esportes</category>
  </programme>

  <programme start="${fmt(slot(-15))}" stop="${fmt(slot(45))}" channel="ch-103">
    <title lang="pt">Boletim Global 24h (EPG Real)</title>
    <desc lang="pt">Principais notícias de tecnologia, economia e mundo em tempo real.</desc>
    <category>Notícias</category>
  </programme>
  <programme start="${fmt(slot(45))}" stop="${fmt(slot(120))}" channel="ch-103">
    <title lang="pt">Radar Inovação &amp; Streaming</title>
    <desc lang="pt">Tendências de mídia, Smart TVs e conectividade.</desc>
    <category>Notícias</category>
  </programme>

  <programme start="${fmt(slot(-25))}" stop="${fmt(slot(65))}" channel="open.cinema">
    <title lang="pt">Big Buck Bunny 4K — Stream Aberto</title>
    <desc lang="pt">Animação de referência HLS com guia XMLTV vinculado pelo tvg-id.</desc>
    <category>Cinema</category>
  </programme>
  <programme start="${fmt(slot(65))}" stop="${fmt(slot(135))}" channel="open.cinema">
    <title lang="pt">Showcase HLS Multi-Bitrate</title>
    <desc lang="pt">Sequência contínua para validação de player adaptativo.</desc>
    <category>Abertos &amp; Testes</category>
  </programme>
</tv>`;
}
