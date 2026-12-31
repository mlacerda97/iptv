import { LiveChannel } from "@/types/iptv";

const PALETTES: Array<[string, string]> = [
  ["#1E293B", "#3B82F6"],
  ["#2E1065", "#7C3AED"],
  ["#0F172A", "#0891B2"],
  ["#3B0764", "#DB2777"],
  ["#064E3B", "#10B981"],
  ["#451A03", "#D97706"],
];

const CATEGORY_MAP_PT: Record<string, string> = {
  movies: "Cinema",
  cinema: "Cinema",
  series: "Séries",
  news: "Notícias",
  sports: "Esportes",
  sport: "Esportes",
  kids: "Infantil",
  animation: "Infantil",
  family: "Infantil",
  documentary: "Documentários",
  documentaries: "Documentários",
  science: "Documentários",
  music: "Música",
  entertainment: "Entretenimento",
  comedy: "Entretenimento",
  classic: "Clássicos",
  culture: "Cultura & Educação",
  education: "Cultura & Educação",
  religious: "Religioso",
  lifestyle: "Estilo de Vida",
  cooking: "Estilo de Vida",
  travel: "Estilo de Vida",
  outdoor: "Estilo de Vida",
  auto: "Esportes",
  business: "Negócios",
  shop: "Compras",
  legislative: "Notícias",
  weather: "Notícias",
  general: "Variedades",
  undefined: "Variedades",
  other: "Variedades",
};

function normalizeCategory(rawGroup?: string): string {
  if (!rawGroup) return "Variedades";
  const parts = rawGroup
    .split(/[;|/]/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return "Variedades";

  // Escolhe a categoria mais específica (evita "General" / "Undefined" se houver outra melhor)
  const preferred =
    parts.find((p) => {
      const low = p.toLowerCase();
      return low !== "general" && low !== "undefined" && low !== "other";
    }) ?? parts[0];

  const mapped = CATEGORY_MAP_PT[preferred.toLowerCase()];
  return mapped || preferred;
}

function extractAttr(line: string, attr: string): string | undefined {
  const regex = new RegExp(`${attr}="([^"]*)"`, "i");
  const match = line.match(regex);
  return match?.[1]?.trim();
}

export function parseM3UContent(content: string, playlistId: string): LiveChannel[] {
  const lines = content
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const channels: LiveChannel[] = [];
  const seenUrls = new Set<string>();
  let pendingMeta: string | null = null;
  let pendingReferer: string | undefined = undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#EXTINF")) {
      pendingMeta = line;
      pendingReferer = extractAttr(line, "http-referrer") || undefined;
    } else if (line.startsWith("#EXTVLCOPT:http-referrer=")) {
      pendingReferer = line.slice("#EXTVLCOPT:http-referrer=".length).trim() || pendingReferer;
    } else if (!line.startsWith("#") && pendingMeta) {
      // Evita duplicatas idênticas dentro da mesma lista
      if (seenUrls.has(line)) {
        pendingMeta = null;
        pendingReferer = undefined;
        continue;
      }
      seenUrls.add(line);

      const effectiveUrl = pendingReferer
        ? `/api/proxy?url=${encodeURIComponent(line)}&referer=${encodeURIComponent(pendingReferer)}`
        : line;

      const commaIdx = pendingMeta.lastIndexOf(",");
      const rawName =
        commaIdx >= 0 ? pendingMeta.slice(commaIdx + 1).trim() : "Canal Importado";
      const fullLabel =
        rawName || extractAttr(pendingMeta, "tvg-name") || `Canal ${channels.length + 1}`;

      const quality: "4K" | "FHD" | "HD" = /2160p|4k|uhd/i.test(fullLabel)
        ? "4K"
        : /1080p|fhd/i.test(fullLabel)
          ? "FHD"
          : "HD";

      // Limpa sufixos técnicos do iptv-org como "(1080p)", "(720p)", "[Not 24/7]", "[Geo-blocked]"
      const cleanName =
        fullLabel
          .replace(/\s*\(\d{3,4}p\)/gi, "")
          .replace(/\s*\[(not 24\/7|geo-blocked)\]/gi, "")
          .replace(/\s+/g, " ")
          .trim() || fullLabel;

      const category = normalizeCategory(extractAttr(pendingMeta, "group-title"));
      const tvgId = extractAttr(pendingMeta, "tvg-id") || undefined;
      const logoUrl = extractAttr(pendingMeta, "tvg-logo");
      const palette = PALETTES[channels.length % PALETTES.length];
      const words = cleanName.split(/\s+/).filter(Boolean);
      const shortCode =
        words.length >= 2
          ? (words[0][0] + words[1][0]).toUpperCase()
          : cleanName.slice(0, 3).toUpperCase();

      channels.push({
        id: `${playlistId}-ch-${channels.length + 1}`,
        tvgId,
        number: String(200 + channels.length + 1),
        name: cleanName,
        shortCode,
        category,
        streamUrl: effectiveUrl,
        logoUrl: logoUrl || undefined,
        accentFrom: palette[0],
        accentTo: palette[1],
        quality,
        playlistId,
        currentProgram: {
          id: `epg-${playlistId}-${channels.length}-now`,
          title: `Ao Vivo · ${cleanName}`,
          description: `Transmissão aberta na categoria ${category}. Sincronize um guia XMLTV para exibir a grade horária completa.`,
          startTime: "Ao Vivo",
          endTime: "24h",
          progress: 50,
          category,
        },
        nextPrograms: [],
      });

      pendingMeta = null;
      pendingReferer = undefined;
    }
  }

  return channels;
}

export const SAMPLE_M3U_TEXT = `#EXTM3U
#EXTINF:-1 tvg-id="open.cinema" group-title="Abertos & Testes",Open Cinema 4K (Mux Test)
https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8
#EXTINF:-1 tvg-id="blender.sintel" group-title="Abertos & Testes",Blender Studio FHD (Sintel)
https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8
#EXTINF:-1 tvg-id="apple.bipbop" group-title="Abertos & Testes",Apple HLS Reference Stream
https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8
#EXTINF:-1 tvg-id="mux.tos" group-title="Documentários",Tears of Steel Showcase HD
https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8`;
