import { Episode, LiveChannel, VodItem } from "@/types/iptv";

const PALETTES: Array<[string, string, string]> = [
  ["#1E1B4B", "#3B82F6", "rgba(59, 130, 246, 0.35)"],
  ["#31102F", "#E11D48", "rgba(225, 29, 72, 0.35)"],
  ["#0B1E38", "#06B6D4", "rgba(6, 182, 212, 0.35)"],
  ["#064E3B", "#10B981", "rgba(16, 185, 129, 0.3)"],
  ["#3B0764", "#EC4899", "rgba(236, 72, 153, 0.3)"],
  ["#451A03", "#F59E0B", "rgba(245, 158, 11, 0.3)"],
];

const MAX_LIVE_CHANNELS = 25000;
const MAX_VOD_MOVIES = 25000;
const MAX_VOD_SERIES = 10000;

function normalizeHost(rawHost: string): string {
  const trimmed = rawHost.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "LuminaTV/1.0",
        Accept: "application/json, text/plain, */*",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Servidor Xtream respondeu HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface XtreamAuthResponse {
  user_info?: {
    auth?: number;
    status?: string;
    exp_date?: string | null;
    active_cons?: string | number;
    max_connections?: string | number;
    message?: string;
  };
}

interface XtreamCategory {
  category_id: string | number;
  category_name: string;
}

interface XtreamLiveStream {
  num?: number;
  name: string;
  stream_id: number | string;
  stream_icon?: string;
  category_id?: string | number;
  epg_channel_id?: string;
}

interface XtreamVodStream {
  name: string;
  stream_id: number | string;
  stream_icon?: string;
  rating?: string | number;
  rating_5based?: number;
  category_id?: string | number;
  container_extension?: string;
  added?: string;
}

interface XtreamSeriesStream {
  name: string;
  series_id: number | string;
  cover?: string;
  plot?: string;
  releaseDate?: string;
  rating?: string | number;
  genre?: string;
  category_id?: string | number;
}

export async function syncXtreamServer(params: {
  playlistId: string;
  host: string;
  username: string;
  password: string;
}): Promise<{
  host: string;
  accountInfo: string;
  channels: LiveChannel[];
  vodItems: VodItem[];
  totals: { liveTotal: number; movieTotal: number; seriesTotal: number };
}> {
  const host = normalizeHost(params.host);
  const baseApi = `${host}/player_api.php?username=${encodeURIComponent(
    params.username
  )}&password=${encodeURIComponent(params.password)}`;

  const auth = await fetchJsonWithTimeout<XtreamAuthResponse>(baseApi);
  if (!auth.user_info || Number(auth.user_info.auth) === 0) {
    throw new Error(
      auth.user_info?.message || "Credenciais Xtream inválidas ou conta inativa."
    );
  }

  const statusText = auth.user_info.status || "Active";
  let expLabel = "Sem expiração";
  if (auth.user_info.exp_date && /^\d+$/.test(String(auth.user_info.exp_date))) {
    const expDate = new Date(Number(auth.user_info.exp_date) * 1000);
    expLabel = `Expira em ${expDate.toLocaleDateString("pt-BR")}`;
  }
  const connLabel = auth.user_info.max_connections
    ? `Conexões: ${auth.user_info.active_cons ?? 0}/${auth.user_info.max_connections}`
    : "";
  const accountInfo = [statusText, expLabel, connLabel].filter(Boolean).join(" · ");

  // Carrega categorias e listas em paralelo (tolerante a servidores que não tenham VOD/Séries)
  const [liveCats, liveStreams, vodCats, vodStreams, seriesCats, seriesList] =
    await Promise.all([
      fetchJsonWithTimeout<XtreamCategory[]>(`${baseApi}&action=get_live_categories`).catch(
        () => []
      ),
      fetchJsonWithTimeout<XtreamLiveStream[]>(`${baseApi}&action=get_live_streams`).catch(
        () => []
      ),
      fetchJsonWithTimeout<XtreamCategory[]>(`${baseApi}&action=get_vod_categories`).catch(
        () => []
      ),
      fetchJsonWithTimeout<XtreamVodStream[]>(`${baseApi}&action=get_vod_streams`).catch(
        () => []
      ),
      fetchJsonWithTimeout<XtreamCategory[]>(
        `${baseApi}&action=get_series_categories`
      ).catch(() => []),
      fetchJsonWithTimeout<XtreamSeriesStream[]>(`${baseApi}&action=get_series`).catch(
        () => []
      ),
    ]);

  const liveCatMap = new Map(
    (Array.isArray(liveCats) ? liveCats : []).map((c) => [
      String(c.category_id),
      c.category_name,
    ])
  );
  const vodCatMap = new Map(
    (Array.isArray(vodCats) ? vodCats : []).map((c) => [
      String(c.category_id),
      c.category_name,
    ])
  );
  const seriesCatMap = new Map(
    (Array.isArray(seriesCats) ? seriesCats : []).map((c) => [
      String(c.category_id),
      c.category_name,
    ])
  );

  const safeLive = Array.isArray(liveStreams) ? liveStreams : [];
  const safeMovies = Array.isArray(vodStreams) ? vodStreams : [];
  const safeSeries = Array.isArray(seriesList) ? seriesList : [];

  const channels: LiveChannel[] = safeLive
    .slice(0, MAX_LIVE_CHANNELS)
    .map((s, idx) => {
      const pal = PALETTES[idx % PALETTES.length];
      const name = (s.name || `Canal ${idx + 1}`).trim();
      const category = liveCatMap.get(String(s.category_id ?? "")) || "TV ao Vivo";
      const words = name.split(/\s+/).filter(Boolean);
      const shortCode =
        words.length >= 2
          ? (words[0][0] + words[1][0]).toUpperCase()
          : name.slice(0, 3).toUpperCase();
      const quality: "4K" | "FHD" | "HD" = /4k|uhd/i.test(name)
        ? "4K"
        : /fhd|1080/i.test(name)
          ? "FHD"
          : "HD";

      return {
        id: `${params.playlistId}-live-${s.stream_id}`,
        tvgId: s.epg_channel_id || undefined,
        playlistId: params.playlistId,
        number: String(s.num || 300 + idx + 1),
        name,
        shortCode,
        category,
        streamUrl: `${host}/live/${encodeURIComponent(
          params.username
        )}/${encodeURIComponent(params.password)}/${s.stream_id}.m3u8`,
        logoUrl: s.stream_icon || undefined,
        accentFrom: pal[0],
        accentTo: pal[1],
        quality,
        currentProgram: {
          id: `epg-${params.playlistId}-${s.stream_id}`,
          title: `Ao Vivo · ${name}`,
          description: `Stream sincronizado via Xtream Codes (${category}).`,
          startTime: "Agora",
          endTime: "Ao Vivo",
          progress: 50,
          category,
        },
        nextPrograms: [],
      };
    });

  const movieVods: VodItem[] = safeMovies.slice(0, MAX_VOD_MOVIES).map((m, idx) => {
    const pal = PALETTES[idx % PALETTES.length];
    const ext = (m.container_extension || "mp4").replace(/^\./, "");
    const genre = vodCatMap.get(String(m.category_id ?? "")) || "Filmes";
    const yearMatch = m.name?.match(/\b(19\d\d|20\d\d)\b/);
    const scoreRaw = Number(m.rating || (m.rating_5based ? m.rating_5based * 2 : 0));
    const score =
      Number.isFinite(scoreRaw) && scoreRaw > 0
        ? Math.min(9.9, scoreRaw).toFixed(1)
        : "8.0";

    return {
      id: `${params.playlistId}-vod-${m.stream_id}`,
      playlistId: params.playlistId,
      type: "movie",
      title: (m.name || `Filme ${idx + 1}`).trim(),
      synopsis: `Filme importado do servidor Xtream (${genre}).`,
      year: yearMatch ? Number(yearMatch[1]) : new Date().getFullYear(),
      rating: "14+",
      score,
      duration: "Filme VOD",
      genres: [genre],
      collection: genre,
      addedAt: m.added && /^\d+$/.test(m.added) ? Number(m.added) * 1000 : Date.now(),
      qualityBadges: [/4k|uhd/i.test(m.name || "") ? "4K UHD" : "Full HD", ext.toUpperCase()],
      streamUrl: `${host}/movie/${encodeURIComponent(
        params.username
      )}/${encodeURIComponent(params.password)}/${m.stream_id}.${ext}`,
      posterUrl: m.stream_icon || undefined,
      accentFrom: pal[0],
      accentTo: pal[1],
      accentGlow: pal[2],
    };
  });

  const seriesVods: VodItem[] = safeSeries
    .slice(0, MAX_VOD_SERIES)
    .map((sr, idx) => {
      const pal = PALETTES[(idx + 2) % PALETTES.length];
      const genre =
        sr.genre?.split(",")[0]?.trim() ||
        seriesCatMap.get(String(sr.category_id ?? "")) ||
        "Séries";
      const yearMatch = sr.releaseDate?.match(/\b(19\d\d|20\d\d)\b/);
      const scoreRaw = Number(sr.rating || 0);
      const score =
        Number.isFinite(scoreRaw) && scoreRaw > 0
          ? Math.min(9.9, scoreRaw).toFixed(1)
          : "8.2";

      return {
        id: `${params.playlistId}-series-${sr.series_id}`,
        playlistId: params.playlistId,
        type: "series",
        title: (sr.name || `Série ${idx + 1}`).trim(),
        synopsis: sr.plot || `Série importada do servidor Xtream (${genre}).`,
        year: yearMatch ? Number(yearMatch[1]) : new Date().getFullYear(),
        rating: "14+",
        score,
        duration: "Série VOD",
        genres: [genre],
        collection: seriesCatMap.get(String(sr.category_id ?? "")) || genre,
        addedAt: Date.now(),
        qualityBadges: ["Full HD", "Xtream"],
        streamUrl: "",
        posterUrl: sr.cover || undefined,
        xtreamSeriesId: String(sr.series_id),
        accentFrom: pal[0],
        accentTo: pal[1],
        accentGlow: pal[2],
        seasons: 1,
      };
    });

  return {
    host,
    accountInfo,
    channels,
    vodItems: [...movieVods, ...seriesVods],
    totals: {
      liveTotal: safeLive.length,
      movieTotal: safeMovies.length,
      seriesTotal: safeSeries.length,
    },
  };
}

interface XtreamSeriesInfoResponse {
  episodes?: Record<
    string,
    Array<{
      id: string | number;
      episode_num?: string | number;
      title?: string;
      container_extension?: string;
      info?: {
        duration?: string;
        plot?: string;
      };
    }>
  >;
}

export async function fetchXtreamSeriesEpisodes(params: {
  host: string;
  username: string;
  password: string;
  seriesId: string;
}): Promise<Episode[]> {
  const host = normalizeHost(params.host);
  const url = `${host}/player_api.php?username=${encodeURIComponent(
    params.username
  )}&password=${encodeURIComponent(
    params.password
  )}&action=get_series_info&series_id=${encodeURIComponent(params.seriesId)}`;

  const data = await fetchJsonWithTimeout<XtreamSeriesInfoResponse>(url);
  const episodes: Episode[] = [];
  if (!data.episodes || typeof data.episodes !== "object") {
    return episodes;
  }

  for (const [seasonKey, list] of Object.entries(data.episodes)) {
    const seasonNum = Number(seasonKey) || 1;
    if (!Array.isArray(list)) continue;
    for (let i = 0; i < list.length; i++) {
      const ep = list[i];
      const ext = (ep.container_extension || "mp4").replace(/^\./, "");
      episodes.push({
        id: `xt-ep-${ep.id}`,
        season: seasonNum,
        episode: Number(ep.episode_num) || i + 1,
        title: ep.title || `Episódio ${i + 1}`,
        duration: ep.info?.duration || "45 min",
        synopsis: ep.info?.plot || "Episódio disponível via Xtream Codes.",
        streamUrl: `${host}/series/${encodeURIComponent(
          params.username
        )}/${encodeURIComponent(params.password)}/${ep.id}.${ext}`,
      });
    }
  }

  return episodes;
}
