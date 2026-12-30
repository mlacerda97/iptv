import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  INITIAL_CHANNELS,
  INITIAL_DEVICES,
  INITIAL_PLAYLISTS,
  INITIAL_VOD_ITEMS,
} from "@/data/mockCatalog";
import {
  Episode,
  LiveChannel,
  PairedDevice,
  PlaylistSource,
  VodItem,
} from "@/types/iptv";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "lumina.db");

declare global {
  var __luminaDb: DatabaseSync | undefined;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      source_label TEXT NOT NULL,
      source_url TEXT,
      xtream_host TEXT,
      xtream_user TEXT,
      xtream_pass_enc TEXT,
      epg_url TEXT,
      channel_count INTEGER NOT NULL DEFAULT 0,
      vod_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      last_synced_at TEXT NOT NULL,
      auto_refresh_hours INTEGER NOT NULL DEFAULT 12,
      account_info TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      playlist_id TEXT NOT NULL,
      number TEXT NOT NULL,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      category TEXT NOT NULL,
      stream_url TEXT NOT NULL,
      logo_url TEXT,
      accent_from TEXT NOT NULL,
      accent_to TEXT NOT NULL,
      quality TEXT NOT NULL,
      current_program_json TEXT NOT NULL,
      next_programs_json TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_channels_playlist ON channels(playlist_id);
    CREATE INDEX IF NOT EXISTS idx_channels_category ON channels(category);

    CREATE TABLE IF NOT EXISTS vod_items (
      id TEXT PRIMARY KEY,
      playlist_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT,
      synopsis TEXT NOT NULL,
      year INTEGER NOT NULL,
      rating TEXT NOT NULL,
      score TEXT NOT NULL,
      duration TEXT NOT NULL,
      genres_json TEXT NOT NULL,
      quality_badges_json TEXT NOT NULL,
      stream_url TEXT NOT NULL,
      poster_url TEXT,
      xtream_series_id TEXT,
      accent_from TEXT NOT NULL,
      accent_to TEXT NOT NULL,
      accent_glow TEXT NOT NULL,
      tagline TEXT,
      featured INTEGER NOT NULL DEFAULT 0,
      seasons INTEGER,
      episodes_json TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_vod_playlist ON vod_items(playlist_id);

    CREATE TABLE IF NOT EXISTS favorites (
      media_key TEXT PRIMARY KEY,
      media_type TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS category_prefs (
      category TEXT PRIMARY KEY,
      visible INTEGER NOT NULL DEFAULT 1,
      pin_protected INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS watch_history (
      media_key TEXT PRIMARY KEY,
      media_type TEXT NOT NULL,
      title TEXT NOT NULL,
      position_seconds REAL NOT NULL DEFAULT 0,
      duration_seconds REAL NOT NULL DEFAULT 0,
      progress_percent INTEGER NOT NULL DEFAULT 0,
      label TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      model TEXT NOT NULL,
      pairing_code TEXT,
      last_active TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'online',
      ip_masked TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);
}

function seedIfEmpty(db: DatabaseSync) {
  const row = db
    .prepare("SELECT COUNT(*) as count FROM playlists")
    .get() as { count: number };

  if (row && row.count > 0) return;

  const now = Date.now();

  const insertPlaylist = db.prepare(`
    INSERT INTO playlists (
      id, name, type, source_label, source_url, epg_url,
      channel_count, vod_count, status, last_synced_at, auto_refresh_hours, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const pl of INITIAL_PLAYLISTS) {
    insertPlaylist.run(
      pl.id,
      pl.name,
      pl.type,
      pl.sourceLabel,
      null,
      pl.epgUrl ?? null,
      pl.channelCount,
      pl.vodCount,
      pl.status,
      pl.lastSyncedAt,
      pl.autoRefreshHours,
      now
    );
  }

  const insertChannel = db.prepare(`
    INSERT INTO channels (
      id, playlist_id, number, name, short_code, category, stream_url,
      logo_url, accent_from, accent_to, quality, current_program_json, next_programs_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  INITIAL_CHANNELS.forEach((ch, idx) => {
    insertChannel.run(
      ch.id,
      ch.playlistId,
      ch.number,
      ch.name,
      ch.shortCode,
      ch.category,
      ch.streamUrl,
      ch.logoUrl ?? null,
      ch.accentFrom,
      ch.accentTo,
      ch.quality,
      JSON.stringify(ch.currentProgram),
      JSON.stringify(ch.nextPrograms),
      idx
    );
  });

  const insertVod = db.prepare(`
    INSERT INTO vod_items (
      id, playlist_id, type, title, subtitle, synopsis, year, rating, score,
      duration, genres_json, quality_badges_json, stream_url, poster_url, xtream_series_id,
      accent_from, accent_to, accent_glow, tagline, featured, seasons, episodes_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT OR IGNORE INTO watch_history (
      media_key, media_type, title, position_seconds, duration_seconds, progress_percent, label, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  INITIAL_VOD_ITEMS.forEach((v, idx) => {
    insertVod.run(
      v.id,
      v.playlistId,
      v.type,
      v.title,
      v.subtitle ?? null,
      v.synopsis,
      v.year,
      v.rating,
      v.score,
      v.duration,
      JSON.stringify(v.genres),
      JSON.stringify(v.qualityBadges),
      v.streamUrl,
      v.posterUrl ?? null,
      v.xtreamSeriesId ?? null,
      v.accentFrom,
      v.accentTo,
      v.accentGlow,
      v.tagline ?? null,
      v.featured ? 1 : 0,
      v.seasons ?? null,
      v.episodes ? JSON.stringify(v.episodes) : null,
      idx
    );

    if (v.continueWatchingProgress && v.continueWatchingProgress > 0) {
      insertHistory.run(
        v.id,
        v.type,
        v.title,
        0,
        0,
        v.continueWatchingProgress,
        v.continueWatchingLabel ?? `${v.continueWatchingProgress}% assistido`,
        now - idx * 1000
      );
    }
  });

  const insertFav = db.prepare(
    "INSERT OR IGNORE INTO favorites (media_key, media_type, created_at) VALUES (?, ?, ?)"
  );
  for (const ch of INITIAL_CHANNELS) {
    if (ch.isFavorite) insertFav.run(ch.id, "live", now);
  }
  insertFav.run("vod-1", "vod", now);
  insertFav.run("vod-3", "vod", now);

  const insertDevice = db.prepare(`
    INSERT INTO devices (id, name, platform, model, pairing_code, last_active, status, ip_masked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  INITIAL_DEVICES.forEach((d, idx) => {
    insertDevice.run(
      d.id,
      d.name,
      d.platform,
      d.model,
      null,
      d.lastActive,
      d.status,
      d.ipMasked,
      now - idx * 1000
    );
  });
}

export function getDb(): DatabaseSync {
  if (!globalThis.__luminaDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    seedIfEmpty(db);
    globalThis.__luminaDb = db;
  }
  return globalThis.__luminaDb;
}

export interface StoredPlaylistRow {
  id: string;
  name: string;
  type: "m3u_url" | "m3u_file" | "xtream" | "demo";
  source_label: string;
  source_url: string | null;
  xtream_host: string | null;
  xtream_user: string | null;
  xtream_pass_enc: string | null;
  epg_url: string | null;
  channel_count: number;
  vod_count: number;
  status: "active" | "syncing" | "error";
  last_synced_at: string;
  auto_refresh_hours: number;
  account_info: string | null;
  created_at: number;
}

export function getPlaylistRowById(id: string): StoredPlaylistRow | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM playlists WHERE id = ?")
    .get(id) as StoredPlaylistRow | undefined;
}

export function getBootstrapData() {
  const db = getDb();

  const playlistRows = db
    .prepare("SELECT * FROM playlists ORDER BY created_at DESC")
    .all() as unknown as StoredPlaylistRow[];

  const playlists: PlaylistSource[] = playlistRows.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    sourceLabel: p.source_label,
    epgUrl: p.epg_url ?? undefined,
    channelCount: p.channel_count,
    vodCount: p.vod_count,
    status: p.status,
    lastSyncedAt: p.last_synced_at,
    autoRefreshHours: p.auto_refresh_hours,
    accountInfo: p.account_info ?? undefined,
  }));

  const favRows = db
    .prepare("SELECT media_key, media_type FROM favorites")
    .all() as unknown as Array<{ media_key: string; media_type: string }>;

  const favoriteChannelIds = favRows
    .filter((r) => r.media_type === "live")
    .map((r) => r.media_key);
  const myListIds = favRows
    .filter((r) => r.media_type === "vod")
    .map((r) => r.media_key);

  const historyRows = db
    .prepare("SELECT * FROM watch_history ORDER BY updated_at DESC")
    .all() as unknown as Array<{
    media_key: string;
    position_seconds: number;
    duration_seconds: number;
    progress_percent: number;
    label: string;
  }>;

  const historyMap = new Map(historyRows.map((h) => [h.media_key, h]));

  const channelRows = db
    .prepare(
      `SELECT c.* FROM channels c
       INNER JOIN playlists p ON p.id = c.playlist_id
       ORDER BY p.created_at DESC, c.sort_order ASC`
    )
    .all() as unknown as Array<{
    id: string;
    playlist_id: string;
    number: string;
    name: string;
    short_code: string;
    category: string;
    stream_url: string;
    logo_url: string | null;
    accent_from: string;
    accent_to: string;
    quality: "4K" | "FHD" | "HD";
    current_program_json: string;
    next_programs_json: string;
  }>;

  const channels: LiveChannel[] = channelRows.map((c) => ({
    id: c.id,
    playlistId: c.playlist_id,
    number: c.number,
    name: c.name,
    shortCode: c.short_code,
    category: c.category,
    streamUrl: c.stream_url,
    logoUrl: c.logo_url ?? undefined,
    accentFrom: c.accent_from,
    accentTo: c.accent_to,
    quality: c.quality,
    isFavorite: favoriteChannelIds.includes(c.id),
    currentProgram: JSON.parse(c.current_program_json),
    nextPrograms: JSON.parse(c.next_programs_json),
  }));

  const vodRows = db
    .prepare(
      `SELECT v.* FROM vod_items v
       INNER JOIN playlists p ON p.id = v.playlist_id
       ORDER BY p.created_at DESC, v.sort_order ASC`
    )
    .all() as unknown as Array<{
    id: string;
    playlist_id: string;
    type: "movie" | "series";
    title: string;
    subtitle: string | null;
    synopsis: string;
    year: number;
    rating: string;
    score: string;
    duration: string;
    genres_json: string;
    quality_badges_json: string;
    stream_url: string;
    poster_url: string | null;
    xtream_series_id: string | null;
    accent_from: string;
    accent_to: string;
    accent_glow: string;
    tagline: string | null;
    featured: number;
    seasons: number | null;
    episodes_json: string | null;
  }>;

  const vodItems: VodItem[] = vodRows.map((v) => {
    const hist = historyMap.get(v.id);
    return {
      id: v.id,
      playlistId: v.playlist_id,
      type: v.type,
      title: v.title,
      subtitle: v.subtitle ?? undefined,
      synopsis: v.synopsis,
      year: v.year,
      rating: v.rating,
      score: v.score,
      duration: v.duration,
      genres: JSON.parse(v.genres_json),
      qualityBadges: JSON.parse(v.quality_badges_json),
      streamUrl: v.stream_url,
      posterUrl: v.poster_url ?? undefined,
      xtreamSeriesId: v.xtream_series_id ?? undefined,
      accentFrom: v.accent_from,
      accentTo: v.accent_to,
      accentGlow: v.accent_glow,
      tagline: v.tagline ?? undefined,
      featured: v.featured === 1,
      seasons: v.seasons ?? undefined,
      episodes: v.episodes_json ? (JSON.parse(v.episodes_json) as Episode[]) : undefined,
      continueWatchingProgress: hist?.progress_percent,
      continueWatchingLabel: hist?.label,
      watchPositionSeconds: hist?.position_seconds,
    };
  });

  const prefRows = db
    .prepare("SELECT category, visible, pin_protected FROM category_prefs")
    .all() as unknown as Array<{
    category: string;
    visible: number;
    pin_protected: number;
  }>;

  const hiddenCategories = prefRows
    .filter((p) => p.visible === 0)
    .map((p) => p.category);
  const pinCategories = prefRows
    .filter((p) => p.pin_protected === 1)
    .map((p) => p.category);

  const deviceRows = db
    .prepare("SELECT * FROM devices ORDER BY created_at DESC")
    .all() as unknown as Array<{
    id: string;
    name: string;
    platform: "android_tv" | "android_mobile" | "web";
    model: string;
    last_active: string;
    status: "online" | "idle";
    ip_masked: string;
  }>;

  const devices: PairedDevice[] = deviceRows.map((d) => ({
    id: d.id,
    name: d.name,
    platform: d.platform,
    model: d.model,
    lastActive: d.last_active,
    status: d.status,
    ipMasked: d.ip_masked,
  }));

  return {
    playlists,
    channels,
    vodItems,
    favoriteChannelIds,
    myListIds,
    hiddenCategories,
    pinCategories,
    devices,
  };
}

export function saveImportedPlaylist(params: {
  id: string;
  name: string;
  type: "m3u_url" | "m3u_file" | "xtream";
  sourceLabel: string;
  sourceUrl?: string;
  xtreamHost?: string;
  xtreamUser?: string;
  xtreamPassEnc?: string;
  epgUrl?: string;
  accountInfo?: string;
  channels: LiveChannel[];
  vodItems: VodItem[];
}) {
  const db = getDb();
  const now = Date.now();
  const syncStamp = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  db.exec("BEGIN");
  try {
    db.prepare(`
      INSERT OR REPLACE INTO playlists (
        id, name, type, source_label, source_url, xtream_host, xtream_user, xtream_pass_enc,
        epg_url, channel_count, vod_count, status, last_synced_at, auto_refresh_hours, account_info, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 12, ?, ?)
    `).run(
      params.id,
      params.name,
      params.type,
      params.sourceLabel,
      params.sourceUrl ?? null,
      params.xtreamHost ?? null,
      params.xtreamUser ?? null,
      params.xtreamPassEnc ?? null,
      params.epgUrl ?? null,
      params.channels.length,
      params.vodItems.length,
      `Sincronizado às ${syncStamp}`,
      params.accountInfo ?? null,
      now
    );

    db.prepare("DELETE FROM channels WHERE playlist_id = ?").run(params.id);
    db.prepare("DELETE FROM vod_items WHERE playlist_id = ?").run(params.id);

    const insertChannel = db.prepare(`
      INSERT INTO channels (
        id, playlist_id, number, name, short_code, category, stream_url,
        logo_url, accent_from, accent_to, quality, current_program_json, next_programs_json, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    params.channels.forEach((ch, idx) => {
      insertChannel.run(
        ch.id,
        params.id,
        ch.number,
        ch.name,
        ch.shortCode,
        ch.category,
        ch.streamUrl,
        ch.logoUrl ?? null,
        ch.accentFrom,
        ch.accentTo,
        ch.quality,
        JSON.stringify(ch.currentProgram),
        JSON.stringify(ch.nextPrograms),
        idx
      );
    });

    const insertVod = db.prepare(`
      INSERT INTO vod_items (
        id, playlist_id, type, title, subtitle, synopsis, year, rating, score,
        duration, genres_json, quality_badges_json, stream_url, poster_url, xtream_series_id,
        accent_from, accent_to, accent_glow, tagline, featured, seasons, episodes_json, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    params.vodItems.forEach((v, idx) => {
      insertVod.run(
        v.id,
        params.id,
        v.type,
        v.title,
        v.subtitle ?? null,
        v.synopsis,
        v.year,
        v.rating,
        v.score,
        v.duration,
        JSON.stringify(v.genres),
        JSON.stringify(v.qualityBadges),
        v.streamUrl,
        v.posterUrl ?? null,
        v.xtreamSeriesId ?? null,
        v.accentFrom,
        v.accentTo,
        v.accentGlow,
        v.tagline ?? null,
        v.featured ? 1 : 0,
        v.seasons ?? null,
        v.episodes ? JSON.stringify(v.episodes) : null,
        idx
      );
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function deletePlaylistById(playlistId: string) {
  const db = getDb();
  db.prepare("DELETE FROM playlists WHERE id = ?").run(playlistId);
}

export function toggleFavorite(mediaKey: string, mediaType: "live" | "vod") {
  const db = getDb();
  const exists = db
    .prepare("SELECT 1 FROM favorites WHERE media_key = ?")
    .get(mediaKey);
  if (exists) {
    db.prepare("DELETE FROM favorites WHERE media_key = ?").run(mediaKey);
    return false;
  }
  db.prepare(
    "INSERT INTO favorites (media_key, media_type, created_at) VALUES (?, ?, ?)"
  ).run(mediaKey, mediaType, Date.now());
  return true;
}

export function updateCategoryPref(
  category: string,
  field: "visible" | "pin_protected"
) {
  const db = getDb();
  const existing = db
    .prepare("SELECT visible, pin_protected FROM category_prefs WHERE category = ?")
    .get(category) as { visible: number; pin_protected: number } | undefined;

  const visible = existing ? existing.visible : 1;
  const pinProtected = existing ? existing.pin_protected : 0;

  const nextVisible = field === "visible" ? (visible === 1 ? 0 : 1) : visible;
  const nextPin =
    field === "pin_protected" ? (pinProtected === 1 ? 0 : 1) : pinProtected;

  db.prepare(`
    INSERT INTO category_prefs (category, visible, pin_protected)
    VALUES (?, ?, ?)
    ON CONFLICT(category) DO UPDATE SET
      visible = excluded.visible,
      pin_protected = excluded.pin_protected
  `).run(category, nextVisible, nextPin);

  return { visible: nextVisible === 1, pinProtected: nextPin === 1 };
}

export function upsertWatchHistory(params: {
  mediaKey: string;
  mediaType: "movie" | "series";
  title: string;
  positionSeconds: number;
  durationSeconds: number;
}) {
  const db = getDb();
  const progress =
    params.durationSeconds > 0
      ? Math.max(
          1,
          Math.min(
            100,
            Math.round((params.positionSeconds / params.durationSeconds) * 100)
          )
        )
      : 0;

  const remainingMin = Math.max(
    1,
    Math.round((params.durationSeconds - params.positionSeconds) / 60)
  );
  const label =
    progress >= 95 ? "Concluído" : `Restam ${remainingMin} min`;

  db.prepare(`
    INSERT INTO watch_history (
      media_key, media_type, title, position_seconds, duration_seconds, progress_percent, label, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(media_key) DO UPDATE SET
      position_seconds = excluded.position_seconds,
      duration_seconds = excluded.duration_seconds,
      progress_percent = excluded.progress_percent,
      label = excluded.label,
      updated_at = excluded.updated_at
  `).run(
    params.mediaKey,
    params.mediaType,
    params.title,
    params.positionSeconds,
    params.durationSeconds,
    progress,
    label,
    Date.now()
  );
}

export function addPairedDevice(code: string, deviceName: string, ipMasked: string) {
  const db = getDb();
  const device: PairedDevice = {
    id: `dev-${Date.now()}`,
    name: deviceName,
    platform: "android_tv",
    model: `Android TV · Pareado via ${code}`,
    lastActive: "Conectado agora",
    status: "online",
    ipMasked,
  };

  db.prepare(`
    INSERT INTO devices (id, name, platform, model, pairing_code, last_active, status, ip_masked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    device.id,
    device.name,
    device.platform,
    device.model,
    code,
    device.lastActive,
    device.status,
    device.ipMasked,
    Date.now()
  );

  return device;
}

export function revokeDeviceById(deviceId: string) {
  const db = getDb();
  db.prepare("DELETE FROM devices WHERE id = ?").run(deviceId);
}
