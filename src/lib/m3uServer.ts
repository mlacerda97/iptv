import { parseM3UContent } from "@/lib/m3uParser";
import { LiveChannel, VodItem } from "@/types/iptv";

const MAX_M3U_CHANNELS = 25000;
const MAX_M3U_VOD = 25000;

export async function fetchRemoteM3U(url: string): Promise<string> {
  const trimmed = url.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("A URL precisa começar com http:// ou https://");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(trimmed, {
      headers: {
        "User-Agent": "LuminaTV/1.0 (IPTV Client)",
        Accept: "*/*",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Servidor respondeu HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Faz o parse de uma lista M3U e separa automaticamente canais ao vivo de filmes VOD
 * (detectando URLs /movie/ ou extensões .mp4/.mkv/.avi).
 */
export function parseM3UIntoMedia(
  content: string,
  playlistId: string
): { channels: LiveChannel[]; vodItems: VodItem[]; totalFound: number } {
  const allEntries = parseM3UContent(content, playlistId);
  const channels: LiveChannel[] = [];
  const vodItems: VodItem[] = [];

  for (const entry of allEntries) {
    const lowerUrl = entry.streamUrl.toLowerCase();
    const isVod =
      lowerUrl.includes("/movie/") ||
      /\.(mp4|mkv|avi|mov)(\?|$)/i.test(lowerUrl);

    if (isVod) {
      if (vodItems.length < MAX_M3U_VOD) {
        const yearMatch = entry.name.match(/\b(19\d\d|20\d\d)\b/);
        vodItems.push({
          id: `${playlistId}-vod-${vodItems.length + 1}`,
          playlistId,
          type: "movie",
          title: entry.name,
          synopsis: `Importado da sua lista M3U (${entry.category}).`,
          year: yearMatch ? Number(yearMatch[1]) : new Date().getFullYear(),
          rating: "14+",
          score: "8.2",
          duration: "VOD",
          genres: [entry.category || "Importados"],
          collection: entry.category || "Catálogo Geral",
          addedAt: Date.now(),
          qualityBadges: [entry.quality === "4K" ? "4K UHD" : entry.quality],
          streamUrl: entry.streamUrl,
          posterUrl: entry.logoUrl,
          accentFrom: entry.accentFrom,
          accentTo: entry.accentTo,
          accentGlow: "rgba(255, 181, 46, 0.25)",
        });
      }
    } else if (channels.length < MAX_M3U_CHANNELS) {
      channels.push(entry);
    }
  }

  return {
    channels,
    vodItems,
    totalFound: allEntries.length,
  };
}
