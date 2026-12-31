import { parseM3UContent } from "@/lib/m3uParser";
import { Episode, LiveChannel, VodItem } from "@/types/iptv";

const MAX_M3U_CHANNELS = 25000;
const MAX_M3U_MOVIES = 25000;
const MAX_M3U_SERIES = 10000;

export async function fetchRemoteM3U(url: string): Promise<string> {
  const trimmed = url.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("A URL precisa começar com http:// ou https://");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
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

export function normalizeMediaTitle(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(4k|uhd|fhd|hd|sd|h265|hevc|dublado|legendado|dual|nacional|pt-br|br)\b/gi, " ")
    .replace(/[\[\(\{][^\]\)\}]*[\]\)\}]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

interface ParsedEpisodeInfo {
  seriesTitle: string;
  season: number;
  episode: number;
  episodeTitle: string;
}

/**
 * Detecta padrões de episódio de série no nome da entrada M3U:
 * - "Breaking Bad S01E02", "Lost S02 E05", "Dark T01E03", "Naruto 1x04", "Série Temporada 2 Episódio 5"
 */
function parseEpisodeFromName(rawName: string): ParsedEpisodeInfo | null {
  const patterns: RegExp[] = [
    /^(.*?)[\s\-–:|]+(?:S|T)(\d{1,2})\s*[-._ ]?\s*(?:E|EP)(\d{1,3})(?:[\s\-–:|]+(.*))?$/i,
    /^(.*?)[\s\-–:|]+(\d{1,2})x(\d{1,3})(?:[\s\-–:|]+(.*))?$/i,
    /^(.*?)[\s\-–:|]+(?:Temp(?:orada)?\.?\s*(\d{1,2}))[\s\-–:|]+(?:Ep(?:is[oó]dio)?\.?\s*(\d{1,3}))(?:[\s\-–:|]+(.*))?$/i,
    /^(.*?)[\s\-–:|]+(?:Ep(?:is[oó]dio)?\.?\s*(\d{1,3}))(?:[\s\-–:|]+(.*))?$/i,
  ];

  for (let i = 0; i < patterns.length; i++) {
    const match = rawName.trim().match(patterns[i]);
    if (!match) continue;

    if (i === 3) {
      const seriesTitle = match[1].trim();
      const epNum = Number(match[2]);
      const extraTitle = match[3]?.trim();
      if (!seriesTitle || !Number.isFinite(epNum)) continue;
      return {
        seriesTitle,
        season: 1,
        episode: epNum,
        episodeTitle: extraTitle || `Episódio ${epNum}`,
      };
    }

    const seriesTitle = match[1].trim();
    const season = Number(match[2]);
    const episode = Number(match[3]);
    const extraTitle = match[4]?.trim();
    if (!seriesTitle || !Number.isFinite(season) || !Number.isFinite(episode)) continue;
    return {
      seriesTitle,
      season: Math.max(1, season),
      episode: Math.max(1, episode),
      episodeTitle: extraTitle || `Episódio ${episode}`,
    };
  }

  return null;
}

function qualityScoreBonus(quality: string): number {
  const q = quality.toUpperCase();
  if (q.includes("4K") || q.includes("UHD")) return 0.7;
  if (q.includes("FHD") || q.includes("1080")) return 0.4;
  return 0.1;
}

function computeInitialScore(params: {
  year: number;
  quality: string;
  hasPoster: boolean;
  episodeCount?: number;
  category?: string;
}): string {
  const currentYear = new Date().getFullYear();
  let score = 7.4;

  // Lançamentos recentes sobem no ranking
  if (params.year >= currentYear) score += 0.9;
  else if (params.year >= currentYear - 1) score += 0.65;
  else if (params.year >= currentYear - 3) score += 0.35;

  score += qualityScoreBonus(params.quality);
  if (params.hasPoster) score += 0.25;

  if (params.episodeCount && params.episodeCount >= 10) score += 0.35;
  else if (params.episodeCount && params.episodeCount >= 3) score += 0.2;

  if (params.category && /lan[çc]amento|destaque|top|4k|original/i.test(params.category)) {
    score += 0.3;
  }

  return Math.min(9.6, Math.max(7.0, score)).toFixed(1);
}

/**
 * Classifica entradas M3U/M3U8 automaticamente em:
 * - TV ao Vivo (`channels`)
 * - Filmes (`vodItems` com type="movie")
 * - Séries (`vodItems` com type="series" e episódios agrupados por temporada)
 * Além de deduplicar dentro do arquivo, calcular ranking inicial e marcar destaques do Hero Banner.
 */
export function parseM3UIntoMedia(
  content: string,
  playlistId: string
): { channels: LiveChannel[]; vodItems: VodItem[]; totalFound: number } {
  const allEntries = parseM3UContent(content, playlistId);
  const now = Date.now();

  const channels: LiveChannel[] = [];
  const seenChannelKeys = new Set<string>();

  const movies: VodItem[] = [];
  const seenMovieKeys = new Set<string>();

  const seriesMap = new Map<
    string,
    {
      vod: VodItem;
      episodeKeys: Set<string>;
      episodes: Episode[];
      seasons: Set<number>;
    }
  >();

  for (const entry of allEntries) {
    const lowerUrl = entry.streamUrl.toLowerCase();
    const lowerCat = entry.category.toLowerCase();
    const hasVideoFileExt = /\.(mp4|mkv|avi|mov|webm)(\?|$)/i.test(lowerUrl);
    const epInfo = parseEpisodeFromName(entry.name);

    const isSeries =
      Boolean(epInfo) ||
      lowerUrl.includes("/series/") ||
      (/s[eé]rie|novela|anime|dorama|miniss[eé]rie/i.test(lowerCat) && hasVideoFileExt);

    const isMovie =
      !isSeries &&
      (lowerUrl.includes("/movie/") ||
        hasVideoFileExt ||
        (/filme|lan[çc]amento|vod|cinema\s*vod/i.test(lowerCat) &&
          !lowerUrl.includes("/live/")));

    if (isSeries) {
      const seriesTitle = epInfo?.seriesTitle || entry.name;
      const normKey = normalizeMediaTitle(seriesTitle) || seriesTitle.toLowerCase();
      const season = epInfo?.season ?? 1;
      const episodeNum = epInfo?.episode ?? 1;
      const epKey = `s${season}e${episodeNum}`;

      let bucket = seriesMap.get(normKey);
      if (!bucket) {
        if (seriesMap.size >= MAX_M3U_SERIES) continue;
        const yearMatch = seriesTitle.match(/\b(19\d\d|20\d\d)\b/);
        const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

        const vod: VodItem = {
          id: `${playlistId}-series-${seriesMap.size + 1}`,
          playlistId,
          type: "series",
          title: seriesTitle.replace(/\s*\((19|20)\d\d\)\s*$/, "").trim() || seriesTitle,
          synopsis: `Série na coleção ${entry.category} com episódios organizados por temporada.`,
          year,
          rating: "14+",
          score: "8.0",
          duration: "1 Temporada",
          genres: [entry.category || "Séries"],
          collection: entry.category || "Séries",
          addedAt: now,
          qualityBadges: [entry.quality === "4K" ? "4K UHD" : entry.quality],
          streamUrl: entry.streamUrl,
          posterUrl: entry.logoUrl,
          accentFrom: entry.accentFrom,
          accentTo: entry.accentTo,
          accentGlow: "rgba(255, 181, 46, 0.25)",
          seasons: 1,
          episodes: [],
        };

        bucket = {
          vod,
          episodeKeys: new Set(),
          episodes: [],
          seasons: new Set(),
        };
        seriesMap.set(normKey, bucket);
      }

      // Se a entrada atual tiver capa e a série ainda não tinha, aproveita
      if (!bucket.vod.posterUrl && entry.logoUrl) {
        bucket.vod.posterUrl = entry.logoUrl;
      }

      if (!bucket.episodeKeys.has(epKey)) {
        bucket.episodeKeys.add(epKey);
        bucket.seasons.add(season);
        bucket.episodes.push({
          id: `${bucket.vod.id}-${epKey}`,
          season,
          episode: episodeNum,
          title: epInfo?.episodeTitle || `Episódio ${episodeNum}`,
          duration: "Episódio",
          synopsis: `${bucket.vod.title} · Temporada ${season}, Episódio ${episodeNum}.`,
          streamUrl: entry.streamUrl,
        });
      }
      continue;
    }

    if (isMovie) {
      if (movies.length >= MAX_M3U_MOVIES) continue;
      const yearMatch = entry.name.match(/\b(19\d\d|20\d\d)\b/);
      const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
      const cleanTitle =
        entry.name.replace(/\s*\((19|20)\d\d\)\s*$/, "").trim() || entry.name;
      const movieKey = `${normalizeMediaTitle(cleanTitle)}|${year}`;

      if (seenMovieKeys.has(movieKey)) continue;
      seenMovieKeys.add(movieKey);

      movies.push({
        id: `${playlistId}-vod-${movies.length + 1}`,
        playlistId,
        type: "movie",
        title: cleanTitle,
        synopsis: `Filme da coleção ${entry.category}.`,
        year,
        rating: "14+",
        score: computeInitialScore({
          year,
          quality: entry.quality,
          hasPoster: Boolean(entry.logoUrl),
          category: entry.category,
        }),
        duration: "Filme",
        genres: [entry.category || "Filmes"],
        collection: entry.category || "Filmes",
        addedAt: now - movies.length * 1000,
        qualityBadges: [entry.quality === "4K" ? "4K UHD" : entry.quality],
        streamUrl: entry.streamUrl,
        posterUrl: entry.logoUrl,
        accentFrom: entry.accentFrom,
        accentTo: entry.accentTo,
        accentGlow: "rgba(255, 181, 46, 0.25)",
      });
      continue;
    }

    // TV ao Vivo (deduplica por nome normalizado + categoria dentro do arquivo)
    if (channels.length < MAX_M3U_CHANNELS) {
      const chKey = `${normalizeMediaTitle(entry.name)}|${entry.category.toLowerCase()}`;
      if (seenChannelKeys.has(chKey)) continue;
      seenChannelKeys.add(chKey);
      channels.push(entry);
    }
  }

  // Finaliza séries agrupadas (ordena episódios, calcula temporadas e nota de ranking)
  const series: VodItem[] = Array.from(seriesMap.values()).map((bucket, idx) => {
    bucket.episodes.sort((a, b) =>
      a.season !== b.season ? a.season - b.season : a.episode - b.episode
    );
    const seasonCount = Math.max(1, bucket.seasons.size);
    const epCount = bucket.episodes.length;
    bucket.vod.seasons = seasonCount;
    bucket.vod.episodes = bucket.episodes;
    bucket.vod.streamUrl = bucket.episodes[0]?.streamUrl || bucket.vod.streamUrl;
    bucket.vod.duration =
      seasonCount === 1
        ? `1 Temporada · ${epCount} ep${epCount === 1 ? "" : "s"}`
        : `${seasonCount} Temporadas · ${epCount} eps`;
    bucket.vod.addedAt = now - idx * 1000;
    bucket.vod.score = computeInitialScore({
      year: bucket.vod.year,
      quality: bucket.vod.qualityBadges[0] || "HD",
      hasPoster: Boolean(bucket.vod.posterUrl),
      episodeCount: epCount,
      category: bucket.vod.collection,
    });
    return bucket.vod;
  });

  // Marca automaticamente os 5 melhores títulos VOD como destaque do Hero Banner da Home
  const allVod = [...movies, ...series];
  const heroCandidates = [...allVod]
    .sort((a, b) => {
      const posterDiff = Number(Boolean(b.posterUrl)) - Number(Boolean(a.posterUrl));
      if (posterDiff !== 0) return posterDiff;
      return Number(b.score) - Number(a.score);
    })
    .slice(0, 5);
  const heroIds = new Set(heroCandidates.map((h) => h.id));
  for (const v of allVod) {
    if (heroIds.has(v.id)) v.featured = true;
  }

  return {
    channels,
    vodItems: allVod,
    totalFound: allEntries.length,
  };
}
