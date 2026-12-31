import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  INITIAL_CHANNELS,
  INITIAL_DEVICES,
  INITIAL_PLAYLISTS,
  INITIAL_VOD_ITEMS,
} from "@/data/mockCatalog";
import { ParsedEpgProgram } from "@/lib/epgParser";
import { normalizeMediaTitle } from "@/lib/m3uServer";
import {
  EpgProgram,
  Episode,
  LiveChannel,
  PairedDevice,
  PlaylistSource,
  VodItem,
} from "@/types/iptv";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "lumina.db");

export const DEMO_USER_ID = "user-demo";
export const DEMO_USER_EMAIL = "demo@lumina.tv";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "admin" | "user";
  status: "active" | "suspended";
  max_devices: number;
  expires_at: number | null;
  created_at: number;
}

declare global {
  var __luminaDb: DatabaseSync | undefined;
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as unknown as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      max_devices INTEGER NOT NULL DEFAULT 5,
      expires_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_label TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pairing_requests (
      code TEXT PRIMARY KEY,
      device_token TEXT NOT NULL UNIQUE,
      device_name TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      user_id TEXT,
      session_token TEXT,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '${DEMO_USER_ID}',
      is_global INTEGER NOT NULL DEFAULT 0,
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
      tvg_id TEXT,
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
      collection_tag TEXT,
      added_at INTEGER,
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

    CREATE TABLE IF NOT EXISTS epg_programs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      epg_source TEXT NOT NULL,
      channel_tvg_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      start_ts INTEGER NOT NULL,
      end_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_favorites (
      user_id TEXT NOT NULL,
      media_key TEXT NOT NULL,
      media_type TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, media_key)
    );

    CREATE TABLE IF NOT EXISTS user_category_prefs (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      visible INTEGER NOT NULL DEFAULT 1,
      pin_protected INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, category)
    );

    CREATE TABLE IF NOT EXISTS user_watch_history (
      user_id TEXT NOT NULL,
      media_key TEXT NOT NULL,
      media_type TEXT NOT NULL,
      title TEXT NOT NULL,
      position_seconds REAL NOT NULL DEFAULT 0,
      duration_seconds REAL NOT NULL DEFAULT 0,
      progress_percent INTEGER NOT NULL DEFAULT 0,
      label TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, media_key)
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '${DEMO_USER_ID}',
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

  // Migrações seguras de bancos existentes das Fases 2/3/5
  if (!hasColumn(db, "users", "role")) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  if (!hasColumn(db, "users", "status")) {
    db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  }
  if (!hasColumn(db, "users", "max_devices")) {
    db.exec("ALTER TABLE users ADD COLUMN max_devices INTEGER NOT NULL DEFAULT 5");
  }
  if (!hasColumn(db, "users", "expires_at")) {
    db.exec("ALTER TABLE users ADD COLUMN expires_at INTEGER");
  }
  if (!hasColumn(db, "channels", "tvg_id")) {
    db.exec("ALTER TABLE channels ADD COLUMN tvg_id TEXT");
  }
  if (!hasColumn(db, "playlists", "user_id")) {
    db.exec(
      `ALTER TABLE playlists ADD COLUMN user_id TEXT NOT NULL DEFAULT '${DEMO_USER_ID}'`
    );
  }
  if (!hasColumn(db, "playlists", "is_global")) {
    db.exec("ALTER TABLE playlists ADD COLUMN is_global INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasColumn(db, "vod_items", "collection_tag")) {
    db.exec("ALTER TABLE vod_items ADD COLUMN collection_tag TEXT");
  }
  if (!hasColumn(db, "vod_items", "added_at")) {
    db.exec("ALTER TABLE vod_items ADD COLUMN added_at INTEGER");
  }
  if (!hasColumn(db, "devices", "user_id")) {
    db.exec(
      `ALTER TABLE devices ADD COLUMN user_id TEXT NOT NULL DEFAULT '${DEMO_USER_ID}'`
    );
  }

  // Configurações padrão da plataforma (Catálogo Pronto + Atualização Diária ativada)
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)"
  );
  insertSetting.run("allow_user_playlists", "0");
  insertSetting.run("daily_sync_enabled", "1");
  insertSetting.run("daily_sync_hour", "04:00");
  insertSetting.run("last_daily_sync_at", "");

  // Backfill de coleções nos itens demo já existentes no banco
  const nowTs = Date.now();
  INITIAL_VOD_ITEMS.forEach((v, idx) => {
    if (v.collection) {
      db.prepare(
        "UPDATE vod_items SET collection_tag = COALESCE(collection_tag, ?), added_at = COALESCE(added_at, ?) WHERE title = ?"
      ).run(v.collection, nowTs - idx * 3600 * 1000, v.title);
    }
  });

  // Garante usuário demo padrão (admin local para testes imediatos do painel /admin)
  db.prepare(`
    INSERT OR IGNORE INTO users (id, email, name, password_hash, role, status, max_devices, expires_at, created_at)
    VALUES (?, ?, ?, ?, 'admin', 'active', 10, NULL, ?)
  `).run(DEMO_USER_ID, DEMO_USER_EMAIL, "Conta Demo (Admin)", "demo-no-password", Date.now());
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(DEMO_USER_ID);

  // Se já existir usuário real cadastrado e nenhum for admin ainda, promove o primeiro real para admin
  const realAdminCount = (
    db
      .prepare("SELECT COUNT(*) as count FROM users WHERE id != ? AND role = 'admin'")
      .get(DEMO_USER_ID) as { count: number }
  ).count;
  if (realAdminCount === 0) {
    const firstReal = db
      .prepare("SELECT id FROM users WHERE id != ? ORDER BY created_at ASC LIMIT 1")
      .get(DEMO_USER_ID) as { id: string } | undefined;
    if (firstReal) {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(firstReal.id);
    }
  }

  // Migra dados antigos (se tabelas da Fase 2/3 existirem) para user_favorites / user_category_prefs / user_watch_history
  const legacyTables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all() as unknown as Array<{ name: string }>;
  const tableSet = new Set(legacyTables.map((t) => t.name));

  if (tableSet.has("favorites")) {
    db.exec(`
      INSERT OR IGNORE INTO user_favorites (user_id, media_key, media_type, created_at)
      SELECT '${DEMO_USER_ID}', media_key, media_type, created_at FROM favorites;
    `);
  }
  if (tableSet.has("category_prefs")) {
    db.exec(`
      INSERT OR IGNORE INTO user_category_prefs (user_id, category, visible, pin_protected)
      SELECT '${DEMO_USER_ID}', category, visible, pin_protected FROM category_prefs;
    `);
  }
  if (tableSet.has("watch_history")) {
    db.exec(`
      INSERT OR IGNORE INTO user_watch_history (
        user_id, media_key, media_type, title, position_seconds, duration_seconds, progress_percent, label, updated_at
      )
      SELECT '${DEMO_USER_ID}', media_key, media_type, title, position_seconds, duration_seconds, progress_percent, label, updated_at
      FROM watch_history;
    `);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists(user_id);
    CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_channels_playlist ON channels(playlist_id);
    CREATE INDEX IF NOT EXISTS idx_channels_category ON channels(category);
    CREATE INDEX IF NOT EXISTS idx_channels_name ON channels(name);
    CREATE INDEX IF NOT EXISTS idx_channels_tvg_id ON channels(tvg_id);
    CREATE INDEX IF NOT EXISTS idx_vod_playlist ON vod_items(playlist_id);
    CREATE INDEX IF NOT EXISTS idx_vod_type_title ON vod_items(type, title);
    CREATE INDEX IF NOT EXISTS idx_epg_channel_time ON epg_programs(channel_tvg_id, start_ts, end_ts);
    CREATE INDEX IF NOT EXISTS idx_epg_source ON epg_programs(epg_source);
  `);
}

export function seedDemoCatalogForUser(db: DatabaseSync, userId: string) {
  // Catálogo inicia limpo (sem canais, filmes ou séries de exemplo).
  // Apenas garante um registro inicial de dispositivo na criação de conta.
  const existingDev = db
    .prepare("SELECT COUNT(*) as count FROM devices WHERE user_id = ?")
    .get(userId) as { count: number };

  if (existingDev && existingDev.count > 0) return;

  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO devices (id, user_id, name, platform, model, pairing_code, last_active, status, ip_masked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `dev-web-${userId}-${now}`,
    userId,
    "Sessão Atual",
    "web",
    "Navegador Web",
    null,
    "Ativo agora",
    "online",
    "127.0.0.1",
    now
  );
}

let schemaInitializedForModule = false;

export function getDb(): DatabaseSync {
  if (!globalThis.__luminaDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    seedDemoCatalogForUser(db, DEMO_USER_ID);
    globalThis.__luminaDb = db;
    schemaInitializedForModule = true;
  } else if (!schemaInitializedForModule) {
    initSchema(globalThis.__luminaDb);
    seedDemoCatalogForUser(globalThis.__luminaDb, DEMO_USER_ID);
    schemaInitializedForModule = true;
  }
  return globalThis.__luminaDb;
}

/* ==================== AUTH & PAIRING REPOSITORY ==================== */

export function findUserByEmail(email: string): UserRecord | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?)")
    .get(email.trim()) as UserRecord | undefined;
}

export function getUserById(id: string): UserRecord | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(id) as UserRecord | undefined;
}

export function createUser(params: {
  email: string;
  name: string;
  passwordHash: string;
  role?: "admin" | "user";
  maxDevices?: number;
  expiresAt?: number | null;
}): UserRecord {
  const db = getDb();
  const normalizedEmail = params.email.trim().toLowerCase();

  // Primeiro usuário real (ou e-mail definido em LUMINA_ADMIN_EMAIL) ganha papel admin automaticamente
  let resolvedRole: "admin" | "user" = params.role ?? "user";
  if (!params.role) {
    const envAdmin = process.env.LUMINA_ADMIN_EMAIL?.trim().toLowerCase();
    const realUserCount = (
      db
        .prepare("SELECT COUNT(*) as count FROM users WHERE id != ?")
        .get(DEMO_USER_ID) as { count: number }
    ).count;
    if (realUserCount === 0 || (envAdmin && envAdmin === normalizedEmail)) {
      resolvedRole = "admin";
    }
  }

  const user: UserRecord = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    email: normalizedEmail,
    name: params.name.trim() || "Usuário Lumina",
    password_hash: params.passwordHash,
    role: resolvedRole,
    status: "active",
    max_devices: params.maxDevices ?? 5,
    expires_at: params.expiresAt ?? null,
    created_at: Date.now(),
  };

  db.prepare(`
    INSERT INTO users (id, email, name, password_hash, role, status, max_devices, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    user.id,
    user.email,
    user.name,
    user.password_hash,
    user.role,
    user.status,
    user.max_devices,
    user.expires_at,
    user.created_at
  );

  seedDemoCatalogForUser(db, user.id);
  return user;
}

export function createSession(params: {
  token: string;
  userId: string;
  deviceLabel: string;
  ttlMs: number;
}) {
  const db = getDb();
  const now = Date.now();
  db.prepare(`
    INSERT INTO sessions (token, user_id, device_label, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(params.token, params.userId, params.deviceLabel, now + params.ttlMs, now);
}

export function getSessionUser(token: string): UserRecord | null {
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token = ?
         AND s.expires_at > ?
         AND u.status = 'active'
         AND (u.expires_at IS NULL OR u.expires_at > ?)`
    )
    .get(token, now, now) as UserRecord | undefined;
  return row ?? null;
}

export function deleteSession(token: string) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export function createPairingRequest(params: {
  code: string;
  deviceToken: string;
  deviceName: string;
  platform: "android_tv" | "android_mobile" | "web";
}) {
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + 5 * 60 * 1000; // 5 minutos

  db.prepare("DELETE FROM pairing_requests WHERE expires_at < ?").run(now);
  db.prepare(`
    INSERT OR REPLACE INTO pairing_requests (
      code, device_token, device_name, platform, status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, 'pending', ?, ?)
  `).run(
    params.code,
    params.deviceToken,
    params.deviceName,
    params.platform,
    expiresAt,
    now
  );

  return { code: params.code, deviceToken: params.deviceToken, expiresAt };
}

export function getPairingStatus(code: string, deviceToken: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM pairing_requests WHERE code = ? AND device_token = ?")
    .get(code.trim().toUpperCase(), deviceToken) as
    | {
        code: string;
        status: "pending" | "paired";
        session_token: string | null;
        expires_at: number;
      }
    | undefined;

  if (!row) return { status: "not_found" as const };
  if (row.expires_at < Date.now() && row.status === "pending") {
    return { status: "expired" as const };
  }
  return {
    status: row.status,
    sessionToken: row.session_token,
    expiresAt: row.expires_at,
  };
}

export function confirmPairingRequest(params: {
  code: string;
  userId: string;
  deviceName: string;
  sessionToken: string;
  ipMasked: string;
  ttlMs: number;
}) {
  const db = getDb();
  const cleanedCode = params.code.trim().toUpperCase();
  const now = Date.now();

  const existing = db
    .prepare("SELECT * FROM pairing_requests WHERE code = ? AND expires_at > ?")
    .get(cleanedCode, now) as
    | {
        code: string;
        platform: "android_tv" | "android_mobile" | "web";
        device_name: string;
      }
    | undefined;

  // Se veio de uma TV real aguardando polling, cria sessão dedicada e libera o login da TV!
  if (existing) {
    createSession({
      token: params.sessionToken,
      userId: params.userId,
      deviceLabel: params.deviceName || existing.device_name,
      ttlMs: params.ttlMs,
    });

    db.prepare(`
      UPDATE pairing_requests
      SET status = 'paired', user_id = ?, session_token = ?
      WHERE code = ?
    `).run(params.userId, params.sessionToken, cleanedCode);
  }

  // Registra também na lista de dispositivos vinculados da conta
  return addPairedDevice(
    params.userId,
    cleanedCode,
    params.deviceName || existing?.device_name || "Android TV",
    params.ipMasked,
    existing?.platform ?? "android_tv",
    Boolean(existing)
  );
}

/* ==================== CATALOG & USER DATA REPOSITORY ==================== */

export interface StoredPlaylistRow {
  id: string;
  user_id: string;
  is_global: number;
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

export function getPlaylistRowById(
  userId: string,
  id: string
): StoredPlaylistRow | undefined {
  const db = getDb();
  return db
    .prepare("SELECT * FROM playlists WHERE id = ? AND (user_id = ? OR is_global = 1)")
    .get(id, userId) as StoredPlaylistRow | undefined;
}

export interface PlatformSettings {
  allowUserPlaylists: boolean;
  dailySyncEnabled: boolean;
  dailySyncHour: string;
  lastDailySyncAt: string;
}

export function getPlatformSettings(): PlatformSettings {
  const db = getDb();
  const rows = db
    .prepare("SELECT key, value FROM platform_settings")
    .all() as unknown as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    allowUserPlaylists: map.get("allow_user_playlists") === "1",
    dailySyncEnabled: map.get("daily_sync_enabled") !== "0",
    dailySyncHour: map.get("daily_sync_hour") || "04:00",
    lastDailySyncAt: map.get("last_daily_sync_at") || "",
  };
}

export function updatePlatformSettings(partial: Partial<PlatformSettings>) {
  const db = getDb();
  const upsert = db.prepare(
    "INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)"
  );
  if (typeof partial.allowUserPlaylists === "boolean") {
    upsert.run("allow_user_playlists", partial.allowUserPlaylists ? "1" : "0");
  }
  if (typeof partial.dailySyncEnabled === "boolean") {
    upsert.run("daily_sync_enabled", partial.dailySyncEnabled ? "1" : "0");
  }
  if (typeof partial.dailySyncHour === "string" && partial.dailySyncHour.trim()) {
    upsert.run("daily_sync_hour", partial.dailySyncHour.trim());
  }
  if (typeof partial.lastDailySyncAt === "string") {
    upsert.run("last_daily_sync_at", partial.lastDailySyncAt);
  }
  return getPlatformSettings();
}

export function getAllRemoteGlobalPlaylists(): StoredPlaylistRow[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT * FROM playlists WHERE is_global = 1 AND type IN ('m3u_url', 'xtream') ORDER BY created_at DESC"
    )
    .all() as unknown as StoredPlaylistRow[];
}

export function deleteGlobalPlaylistById(playlistId: string) {
  const db = getDb();
  db.prepare("DELETE FROM playlists WHERE id = ? AND is_global = 1").run(playlistId);
}

export function listGlobalChannelsForHealthCheck(playlistId?: string): Array<{
  id: string;
  playlistId: string;
  streamUrl: string;
}> {
  const db = getDb();
  const rows = (
    playlistId
      ? db
          .prepare(
            `SELECT c.id, c.playlist_id, c.stream_url FROM channels c
             INNER JOIN playlists p ON p.id = c.playlist_id
             WHERE p.is_global = 1 AND p.id = ?`
          )
          .all(playlistId)
      : db
          .prepare(
            `SELECT c.id, c.playlist_id, c.stream_url FROM channels c
             INNER JOIN playlists p ON p.id = c.playlist_id
             WHERE p.is_global = 1`
          )
          .all()
  ) as unknown as Array<{ id: string; playlist_id: string; stream_url: string }>;

  return rows.map((r) => ({
    id: r.id,
    playlistId: r.playlist_id,
    streamUrl: r.stream_url,
  }));
}

export function listGlobalVodForHealthCheck(playlistId?: string): Array<{
  id: string;
  playlistId: string;
  streamUrl: string;
}> {
  const db = getDb();
  const rows = (
    playlistId
      ? db
          .prepare(
            `SELECT v.id, v.playlist_id, v.stream_url FROM vod_items v
             INNER JOIN playlists p ON p.id = v.playlist_id
             WHERE p.is_global = 1 AND p.id = ? AND v.stream_url != ''`
          )
          .all(playlistId)
      : db
          .prepare(
            `SELECT v.id, v.playlist_id, v.stream_url FROM vod_items v
             INNER JOIN playlists p ON p.id = v.playlist_id
             WHERE p.is_global = 1 AND v.stream_url != ''`
          )
          .all()
  ) as unknown as Array<{ id: string; playlist_id: string; stream_url: string }>;

  return rows.map((r) => ({
    id: r.id,
    playlistId: r.playlist_id,
    streamUrl: r.stream_url,
  }));
}

export function deleteOfflineChannelsByIds(
  channelIds: string[],
  vodIds: string[] = []
) {
  if (channelIds.length === 0 && vodIds.length === 0) return;
  const db = getDb();
  db.exec("BEGIN");
  try {
    if (channelIds.length > 0) {
      const delCh = db.prepare("DELETE FROM channels WHERE id = ?");
      for (const id of channelIds) delCh.run(id);
    }
    if (vodIds.length > 0) {
      const delVod = db.prepare("DELETE FROM vod_items WHERE id = ?");
      for (const id of vodIds) delVod.run(id);
    }
    // Atualiza a contagem real de canais e VOD nas playlists globais
    db.exec(`
      UPDATE playlists
      SET channel_count = (SELECT COUNT(*) FROM channels WHERE channels.playlist_id = playlists.id),
          vod_count = (SELECT COUNT(*) FROM vod_items WHERE vod_items.playlist_id = playlists.id)
      WHERE is_global = 1
    `);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface EpgRow {
  id: number;
  channel_tvg_id: string;
  title: string;
  description: string;
  category: string;
  start_ts: number;
  end_ts: number;
}

function enrichChannelsWithEpg(db: DatabaseSync, channels: LiveChannel[]): LiveChannel[] {
  if (channels.length === 0) return channels;

  const epgCount = (
    db.prepare("SELECT COUNT(*) as count FROM epg_programs").get() as { count: number }
  ).count;
  if (epgCount === 0) return channels;

  const now = Date.now();
  const lookupStmt = db.prepare(`
    SELECT id, channel_tvg_id, title, description, category, start_ts, end_ts
    FROM epg_programs
    WHERE LOWER(channel_tvg_id) = ? AND end_ts > ?
    ORDER BY start_ts ASC
    LIMIT 5
  `);

  return channels.map((ch) => {
    const keys = [ch.tvgId, ch.id]
      .filter((k): k is string => Boolean(k))
      .map((k) => k.toLowerCase());

    let rows: EpgRow[] = [];
    for (const key of keys) {
      rows = lookupStmt.all(key, now) as unknown as EpgRow[];
      if (rows.length > 0) break;
    }

    if (rows.length === 0) return ch;

    const currentRow =
      rows.find((r) => r.start_ts <= now && r.end_ts > now) ?? rows[0];
    const upcomingRows = rows.filter((r) => r.id !== currentRow.id && r.start_ts >= now);

    const span = Math.max(1, currentRow.end_ts - currentRow.start_ts);
    const progress =
      currentRow.start_ts <= now
        ? Math.max(1, Math.min(99, Math.round(((now - currentRow.start_ts) / span) * 100)))
        : 0;

    const currentProgram: EpgProgram = {
      id: `epg-db-${currentRow.id}`,
      title: currentRow.title,
      description: currentRow.description,
      startTime: formatClock(currentRow.start_ts),
      endTime: formatClock(currentRow.end_ts),
      progress,
      category: currentRow.category,
    };

    const nextPrograms: EpgProgram[] = upcomingRows.slice(0, 4).map((r) => ({
      id: `epg-db-${r.id}`,
      title: r.title,
      description: r.description,
      startTime: formatClock(r.start_ts),
      endTime: formatClock(r.end_ts),
      progress: 0,
      category: r.category,
    }));

    return {
      ...ch,
      currentProgram,
      nextPrograms: nextPrograms.length > 0 ? nextPrograms : ch.nextPrograms,
    };
  });
}

interface ChannelDbRow {
  id: string;
  tvg_id: string | null;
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
}

interface VodDbRow {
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
  collection_tag: string | null;
  added_at: number | null;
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
}

function mapChannelRow(c: ChannelDbRow, favoriteSet: Set<string>): LiveChannel {
  return {
    id: c.id,
    tvgId: c.tvg_id ?? undefined,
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
    isFavorite: favoriteSet.has(c.id),
    currentProgram: JSON.parse(c.current_program_json),
    nextPrograms: JSON.parse(c.next_programs_json),
  };
}

function mapVodRow(
  v: VodDbRow,
  historyMap: Map<
    string,
    { position_seconds: number; progress_percent: number; label: string }
  >
): VodItem {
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
    collection: v.collection_tag ?? undefined,
    addedAt: v.added_at ?? undefined,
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
}

export function getEpgStats() {
  const db = getDb();
  const now = Date.now();
  const totalPrograms = (
    db
      .prepare("SELECT COUNT(*) as count FROM epg_programs WHERE end_ts > ?")
      .get(now) as { count: number }
  ).count;
  const distinctChannels = (
    db
      .prepare(
        "SELECT COUNT(DISTINCT LOWER(channel_tvg_id)) as count FROM epg_programs WHERE end_ts > ?"
      )
      .get(now) as { count: number }
  ).count;
  return { totalPrograms, distinctChannels };
}

export function saveEpgPrograms(epgSource: string, programs: ParsedEpgProgram[]) {
  const db = getDb();
  const pruneBefore = Date.now() - 6 * 60 * 60 * 1000;

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM epg_programs WHERE epg_source = ?").run(epgSource);
    db.prepare("DELETE FROM epg_programs WHERE end_ts < ?").run(pruneBefore);

    const insert = db.prepare(`
      INSERT INTO epg_programs (
        epg_source, channel_tvg_id, title, description, category, start_ts, end_ts
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const p of programs) {
      insert.run(
        epgSource,
        p.channelTvgId,
        p.title,
        p.description,
        p.category,
        p.startTs,
        p.endTs
      );
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

function qualityRank(q: string): number {
  const up = q.toUpperCase();
  if (up.includes("4K") || up.includes("UHD")) return 3;
  if (up.includes("FHD") || up.includes("1080")) return 2;
  return 1;
}

/**
 * Deduplica canais entre múltiplas listas (mantendo maior qualidade e quem tem logo).
 */
function deduplicateChannels(list: LiveChannel[]): LiveChannel[] {
  const map = new Map<string, LiveChannel>();
  for (const ch of list) {
    const key = ch.tvgId
      ? `tvg:${ch.tvgId.toLowerCase()}`
      : `name:${normalizeMediaTitle(ch.name) || ch.id}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, ch);
      continue;
    }
    const curScore = qualityRank(ch.quality) * 2 + (ch.logoUrl ? 1 : 0);
    const prevScore = qualityRank(existing.quality) * 2 + (existing.logoUrl ? 1 : 0);
    if (curScore > prevScore) {
      map.set(key, ch);
    }
  }
  return Array.from(map.values());
}

/**
 * Deduplica filmes e mescla episódios de séries duplicadas vindas de múltiplas listas,
 * além de aplicar bônus dinâmico de popularidade real (assistidos + favoritados na plataforma).
 */
function deduplicateAndRankVod(
  db: DatabaseSync,
  list: VodItem[]
): VodItem[] {
  const watchCounts = new Map<string, number>();
  const favCounts = new Map<string, number>();

  const watchRows = db
    .prepare("SELECT media_key, COUNT(*) as cnt FROM user_watch_history GROUP BY media_key")
    .all() as unknown as Array<{ media_key: string; cnt: number }>;
  for (const r of watchRows) watchCounts.set(r.media_key, r.cnt);

  const favRows = db
    .prepare(
      "SELECT media_key, COUNT(*) as cnt FROM user_favorites WHERE media_type = 'vod' GROUP BY media_key"
    )
    .all() as unknown as Array<{ media_key: string; cnt: number }>;
  for (const r of favRows) favCounts.set(r.media_key, r.cnt);

  const map = new Map<string, VodItem>();

  for (const item of list) {
    const normTitle = normalizeMediaTitle(item.title) || item.id;
    const key =
      item.type === "series"
        ? `series:${normTitle}`
        : `movie:${normTitle}|${item.year}`;

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ...item,
        episodes: item.episodes ? [...item.episodes] : undefined,
      });
      continue;
    }

    if (item.type === "series") {
      // Mescla episódios e temporadas de múltiplas listas sem duplicar SxxExx
      const mergedEps = [...(existing.episodes ?? [])];
      const epKeys = new Set(mergedEps.map((e) => `s${e.season}e${e.episode}`));
      for (const ep of item.episodes ?? []) {
        const ek = `s${ep.season}e${ep.episode}`;
        if (!epKeys.has(ek)) {
          epKeys.add(ek);
          mergedEps.push(ep);
        }
      }
      mergedEps.sort((a, b) =>
        a.season !== b.season ? a.season - b.season : a.episode - b.episode
      );
      const seasonsSet = new Set(mergedEps.map((e) => e.season));
      existing.episodes = mergedEps.length > 0 ? mergedEps : existing.episodes;
      existing.seasons = Math.max(existing.seasons ?? 1, seasonsSet.size || 1);
      if (!existing.posterUrl && item.posterUrl) existing.posterUrl = item.posterUrl;
      if (item.featured) existing.featured = true;
    } else {
      // Para filmes duplicados entre listas, mantém o de melhor qualidade / com capa
      const curRank =
        qualityRank(item.qualityBadges[0] || "HD") * 2 + (item.posterUrl ? 1 : 0);
      const prevRank =
        qualityRank(existing.qualityBadges[0] || "HD") * 2 + (existing.posterUrl ? 1 : 0);
      if (curRank > prevRank) {
        map.set(key, item);
      }
    }
  }

  // Aplica bônus real de popularidade da plataforma (assistidos + Minha Lista) no score dos Top 10
  return Array.from(map.values()).map((v) => {
    const watches = watchCounts.get(v.id) ?? 0;
    const favs = favCounts.get(v.id) ?? 0;
    if (watches === 0 && favs === 0) return v;
    const base = Number(v.score) || 8.0;
    const boosted = Math.min(9.9, base + watches * 0.15 + favs * 0.2);
    return { ...v, score: boosted.toFixed(1) };
  });
}

export function queryCatalog(
  userId: string,
  params: {
    type: "live" | "movie" | "series";
    category?: string;
    q?: string;
    favoritesOnly?: boolean;
    limit?: number;
    offset?: number;
  }
) {
  const db = getDb();
  const limit = Math.min(2000, Math.max(1, params.limit ?? 150));
  const offset = Math.max(0, params.offset ?? 0);
  const q = params.q?.trim().toLowerCase() ?? "";

  const favRows = db
    .prepare("SELECT media_key, media_type FROM user_favorites WHERE user_id = ?")
    .all(userId) as unknown as Array<{ media_key: string; media_type: string }>;
  const favLive = new Set(favRows.filter((r) => r.media_type === "live").map((r) => r.media_key));
  const favVod = new Set(favRows.filter((r) => r.media_type === "vod").map((r) => r.media_key));

  if (params.type === "live") {
    const hiddenRows = db
      .prepare("SELECT category FROM user_category_prefs WHERE user_id = ? AND visible = 0")
      .all(userId) as unknown as Array<{ category: string }>;
    const hiddenSet = new Set(hiddenRows.map((h) => h.category));

    const where: string[] = ["(p.user_id = ? OR p.is_global = 1)"];
    const args: Array<string | number> = [userId];

    if (params.category && params.category !== "Todos" && params.category !== "Favoritos") {
      where.push("c.category = ?");
      args.push(params.category);
    }
    if (q) {
      where.push(
        "(LOWER(c.name) LIKE ? OR LOWER(c.category) LIKE ? OR c.number LIKE ? OR LOWER(c.current_program_json) LIKE ?)"
      );
      const pattern = `%${q}%`;
      args.push(pattern, pattern, pattern, pattern);
    }
    if (params.favoritesOnly || params.category === "Favoritos") {
      where.push(
        "EXISTS (SELECT 1 FROM user_favorites f WHERE f.user_id = ? AND f.media_key = c.id AND f.media_type = 'live')"
      );
      args.push(userId);
    }
    if (hiddenSet.size > 0) {
      const placeholders = Array.from(hiddenSet).map(() => "?").join(",");
      where.push(`c.category NOT IN (${placeholders})`);
      args.push(...Array.from(hiddenSet));
    }

    const whereSql = `WHERE ${where.join(" AND ")}`;
    const total = (
      db
        .prepare(
          `SELECT COUNT(*) as count FROM channels c
           INNER JOIN playlists p ON p.id = c.playlist_id
           ${whereSql}`
        )
        .get(...args) as { count: number }
    ).count;

    const rows = db
      .prepare(
        `SELECT c.* FROM channels c
         INNER JOIN playlists p ON p.id = c.playlist_id
         ${whereSql}
         ORDER BY p.created_at DESC, c.sort_order ASC
         LIMIT ? OFFSET ?`
      )
      .all(...args, limit, offset) as unknown as ChannelDbRow[];

    const mapped = deduplicateChannels(
      enrichChannelsWithEpg(
        db,
        rows.map((r) => mapChannelRow(r, favLive))
      )
    );

    return { items: mapped, total, limit, offset };
  }

  const historyRows = db
    .prepare(
      "SELECT media_key, position_seconds, progress_percent, label FROM user_watch_history WHERE user_id = ?"
    )
    .all(userId) as unknown as Array<{
    media_key: string;
    position_seconds: number;
    progress_percent: number;
    label: string;
  }>;
  const historyMap = new Map(historyRows.map((h) => [h.media_key, h]));

  const where: string[] = ["(p.user_id = ? OR p.is_global = 1)", "v.type = ?"];
  const args: Array<string | number> = [userId, params.type];

  if (params.category && params.category !== "Todos") {
    where.push("LOWER(v.genres_json) LIKE ?");
    args.push(`%${params.category.toLowerCase()}%`);
  }
  if (q) {
    where.push("(LOWER(v.title) LIKE ? OR LOWER(v.synopsis) LIKE ? OR LOWER(v.genres_json) LIKE ?)");
    const pattern = `%${q}%`;
    args.push(pattern, pattern, pattern);
  }
  if (params.favoritesOnly) {
    where.push(
      "EXISTS (SELECT 1 FROM user_favorites f WHERE f.user_id = ? AND f.media_key = v.id AND f.media_type = 'vod')"
    );
    args.push(userId);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;
  const total = (
    db
      .prepare(
        `SELECT COUNT(*) as count FROM vod_items v
         INNER JOIN playlists p ON p.id = v.playlist_id
         ${whereSql}`
      )
      .get(...args) as { count: number }
  ).count;

  const rows = db
    .prepare(
      `SELECT v.* FROM vod_items v
       INNER JOIN playlists p ON p.id = v.playlist_id
       ${whereSql}
       ORDER BY p.created_at DESC, v.sort_order ASC
       LIMIT ? OFFSET ?`
    )
    .all(...args, limit, offset) as unknown as VodDbRow[];

  return {
    items: deduplicateAndRankVod(
      db,
      rows.map((r) => mapVodRow(r, historyMap))
    ),
    total,
    limit,
    offset,
    myListCount: favVod.size,
  };
}

export function getBootstrapData(userId: string = DEMO_USER_ID) {
  const db = getDb();
  const user = getUserById(userId);

  const playlistRows = db
    .prepare(
      "SELECT * FROM playlists WHERE (user_id = ? OR is_global = 1) ORDER BY is_global DESC, created_at DESC"
    )
    .all(userId) as unknown as StoredPlaylistRow[];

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
    isGlobal: p.is_global === 1,
  }));

  const favRows = db
    .prepare("SELECT media_key, media_type FROM user_favorites WHERE user_id = ?")
    .all(userId) as unknown as Array<{ media_key: string; media_type: string }>;

  const favoriteChannelIds = favRows
    .filter((r) => r.media_type === "live")
    .map((r) => r.media_key);
  const favLiveSet = new Set(favoriteChannelIds);
  const myListIds = favRows
    .filter((r) => r.media_type === "vod")
    .map((r) => r.media_key);

  const historyRows = db
    .prepare("SELECT * FROM user_watch_history WHERE user_id = ? ORDER BY updated_at DESC")
    .all(userId) as unknown as Array<{
    media_key: string;
    position_seconds: number;
    duration_seconds: number;
    progress_percent: number;
    label: string;
  }>;

  const historyMap = new Map(historyRows.map((h) => [h.media_key, h]));

  const totalChannels = (
    db
      .prepare(
        `SELECT COUNT(*) as count FROM channels c
         INNER JOIN playlists p ON p.id = c.playlist_id
         WHERE (p.user_id = ? OR p.is_global = 1)`
      )
      .get(userId) as { count: number }
  ).count;

  const totalVod = (
    db
      .prepare(
        `SELECT COUNT(*) as count FROM vod_items v
         INNER JOIN playlists p ON p.id = v.playlist_id
         WHERE (p.user_id = ? OR p.is_global = 1)`
      )
      .get(userId) as { count: number }
  ).count;

  const categorySummary = db
    .prepare(
      `SELECT c.category as name, COUNT(*) as count FROM channels c
       INNER JOIN playlists p ON p.id = c.playlist_id
       WHERE (p.user_id = ? OR p.is_global = 1)
       GROUP BY c.category
       ORDER BY count DESC`
    )
    .all(userId) as unknown as Array<{ name: string; count: number }>;

  const channelRows = db
    .prepare(
      `SELECT c.* FROM channels c
       INNER JOIN playlists p ON p.id = c.playlist_id
       WHERE (p.user_id = ? OR p.is_global = 1)
       ORDER BY p.is_global DESC, p.created_at DESC, c.sort_order ASC
       LIMIT 400`
    )
    .all(userId) as unknown as ChannelDbRow[];

  const channels = deduplicateChannels(
    enrichChannelsWithEpg(
      db,
      channelRows.map((c) => mapChannelRow(c, favLiveSet))
    )
  );

  // Busca balanceada: até 150 Filmes + até 150 Séries para garantir Top 10 Filmes e Top 10 Séries na Home
  const movieRows = db
    .prepare(
      `SELECT v.* FROM vod_items v
       INNER JOIN playlists p ON p.id = v.playlist_id
       WHERE (p.user_id = ? OR p.is_global = 1) AND v.type = 'movie'
       ORDER BY v.featured DESC, CAST(v.score AS REAL) DESC, p.is_global DESC, v.sort_order ASC
       LIMIT 150`
    )
    .all(userId) as unknown as VodDbRow[];

  const seriesRows = db
    .prepare(
      `SELECT v.* FROM vod_items v
       INNER JOIN playlists p ON p.id = v.playlist_id
       WHERE (p.user_id = ? OR p.is_global = 1) AND v.type = 'series'
       ORDER BY v.featured DESC, CAST(v.score AS REAL) DESC, p.is_global DESC, v.sort_order ASC
       LIMIT 150`
    )
    .all(userId) as unknown as VodDbRow[];

  const vodItems = deduplicateAndRankVod(
    db,
    [...movieRows, ...seriesRows].map((v) => mapVodRow(v, historyMap))
  );

  const prefRows = db
    .prepare("SELECT category, visible, pin_protected FROM user_category_prefs WHERE user_id = ?")
    .all(userId) as unknown as Array<{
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
    .prepare("SELECT * FROM devices WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as unknown as Array<{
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
    user: user
      ? {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          isDemo: user.id === DEMO_USER_ID,
        }
      : null,
    playlists,
    channels,
    vodItems,
    favoriteChannelIds,
    myListIds,
    hiddenCategories,
    pinCategories,
    devices,
    totals: {
      channels: totalChannels,
      vod: totalVod,
      epg: getEpgStats(),
    },
    categorySummary,
    platformSettings: getPlatformSettings(),
  };
}

export function saveImportedPlaylist(params: {
  id: string;
  userId: string;
  isGlobal?: boolean;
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
        id, user_id, is_global, name, type, source_label, source_url, xtream_host, xtream_user, xtream_pass_enc,
        epg_url, channel_count, vod_count, status, last_synced_at, auto_refresh_hours, account_info, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 12, ?, ?)
    `).run(
      params.id,
      params.userId,
      params.isGlobal ? 1 : 0,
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
        id, tvg_id, playlist_id, number, name, short_code, category, stream_url,
        logo_url, accent_from, accent_to, quality, current_program_json, next_programs_json, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    params.channels.forEach((ch, idx) => {
      insertChannel.run(
        ch.id,
        ch.tvgId ?? null,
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
        duration, genres_json, collection_tag, added_at, quality_badges_json, stream_url, poster_url, xtream_series_id,
        accent_from, accent_to, accent_glow, tagline, featured, seasons, episodes_json, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        v.collection ?? v.genres[0] ?? "Catálogo Geral",
        v.addedAt ?? now,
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

export function deletePlaylistById(userId: string, playlistId: string) {
  const db = getDb();
  db.prepare("DELETE FROM playlists WHERE id = ? AND user_id = ?").run(
    playlistId,
    userId
  );
}

export function toggleFavorite(
  userId: string,
  mediaKey: string,
  mediaType: "live" | "vod"
) {
  const db = getDb();
  const exists = db
    .prepare("SELECT 1 FROM user_favorites WHERE user_id = ? AND media_key = ?")
    .get(userId, mediaKey);
  if (exists) {
    db.prepare("DELETE FROM user_favorites WHERE user_id = ? AND media_key = ?").run(
      userId,
      mediaKey
    );
    return false;
  }
  db.prepare(
    "INSERT INTO user_favorites (user_id, media_key, media_type, created_at) VALUES (?, ?, ?, ?)"
  ).run(userId, mediaKey, mediaType, Date.now());
  return true;
}

export function updateCategoryPref(
  userId: string,
  category: string,
  field: "visible" | "pin_protected"
) {
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT visible, pin_protected FROM user_category_prefs WHERE user_id = ? AND category = ?"
    )
    .get(userId, category) as { visible: number; pin_protected: number } | undefined;

  const visible = existing ? existing.visible : 1;
  const pinProtected = existing ? existing.pin_protected : 0;

  const nextVisible = field === "visible" ? (visible === 1 ? 0 : 1) : visible;
  const nextPin =
    field === "pin_protected" ? (pinProtected === 1 ? 0 : 1) : pinProtected;

  db.prepare(`
    INSERT INTO user_category_prefs (user_id, category, visible, pin_protected)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, category) DO UPDATE SET
      visible = excluded.visible,
      pin_protected = excluded.pin_protected
  `).run(userId, category, nextVisible, nextPin);

  return { visible: nextVisible === 1, pinProtected: nextPin === 1 };
}

export function upsertWatchHistory(
  userId: string,
  params: {
    mediaKey: string;
    mediaType: "movie" | "series";
    title: string;
    positionSeconds: number;
    durationSeconds: number;
  }
) {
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
  const label = progress >= 95 ? "Concluído" : `Restam ${remainingMin} min`;

  db.prepare(`
    INSERT INTO user_watch_history (
      user_id, media_key, media_type, title, position_seconds, duration_seconds, progress_percent, label, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, media_key) DO UPDATE SET
      position_seconds = excluded.position_seconds,
      duration_seconds = excluded.duration_seconds,
      progress_percent = excluded.progress_percent,
      label = excluded.label,
      updated_at = excluded.updated_at
  `).run(
    userId,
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

export function addPairedDevice(
  userId: string,
  code: string,
  deviceName: string,
  ipMasked: string,
  platform: "android_tv" | "android_mobile" | "web" = "android_tv",
  realPairing = false
) {
  const db = getDb();
  const device: PairedDevice = {
    id: `dev-${Date.now()}`,
    name: deviceName,
    platform,
    model: realPairing
      ? `Sessão vinculada ao vivo · ${code}`
      : `Android TV · Pareado via ${code}`,
    lastActive: "Conectado agora",
    status: "online",
    ipMasked,
  };

  db.prepare(`
    INSERT INTO devices (id, user_id, name, platform, model, pairing_code, last_active, status, ip_masked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    device.id,
    userId,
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

export function revokeDeviceById(userId: string, deviceId: string) {
  const db = getDb();
  db.prepare("DELETE FROM devices WHERE id = ? AND user_id = ?").run(
    deviceId,
    userId
  );
}

/* ==================== PLATFORM SUPER-ADMIN REPOSITORY ==================== */

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  status: "active" | "suspended";
  maxDevices: number;
  expiresAt: number | null;
  createdAt: number;
  isDemo: boolean;
  playlistCount: number;
  channelCount: number;
  deviceCount: number;
  activeSessionCount: number;
}

export interface AdminSessionRecord {
  tokenPrefix: string;
  token: string;
  userId: string;
  userName: string;
  userEmail: string;
  deviceLabel: string;
  createdAt: number;
  expiresAt: number;
}

export interface AdminGlobalDeviceRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  name: string;
  platform: "android_tv" | "android_mobile" | "web";
  model: string;
  lastActive: string;
  status: "online" | "idle";
  ipMasked: string;
}

export function getPlatformAdminOverview() {
  const db = getDb();
  const now = Date.now();

  // Remove sessões expiradas
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);

  const totalUsers = (
    db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number }
  ).count;
  const activeUsers = (
    db
      .prepare(
        "SELECT COUNT(*) as count FROM users WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ?)"
      )
      .get(now) as { count: number }
  ).count;
  const suspendedUsers = totalUsers - activeUsers;
  const activeSessions = (
    db.prepare("SELECT COUNT(*) as count FROM sessions WHERE expires_at > ?").get(now) as {
      count: number;
    }
  ).count;
  const totalPlaylists = (
    db.prepare("SELECT COUNT(*) as count FROM playlists").get() as { count: number }
  ).count;
  const totalChannels = (
    db.prepare("SELECT COUNT(*) as count FROM channels").get() as { count: number }
  ).count;
  const totalVod = (
    db.prepare("SELECT COUNT(*) as count FROM vod_items").get() as { count: number }
  ).count;
  const totalDevices = (
    db.prepare("SELECT COUNT(*) as count FROM devices").get() as { count: number }
  ).count;

  let dbSizeKb = 0;
  try {
    dbSizeKb = Math.round(fs.statSync(DB_PATH).size / 1024);
  } catch {
    dbSizeKb = 0;
  }

  const userRows = db
    .prepare(
      `SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.status,
        u.max_devices,
        u.expires_at,
        u.created_at,
        (SELECT COUNT(*) FROM playlists p WHERE p.user_id = u.id) as playlist_count,
        (SELECT COUNT(*) FROM channels c INNER JOIN playlists p ON p.id = c.playlist_id WHERE p.user_id = u.id) as channel_count,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) as device_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) as session_count
      FROM users u
      ORDER BY u.created_at DESC`
    )
    .all(now) as unknown as Array<{
    id: string;
    name: string;
    email: string;
    role: "admin" | "user";
    status: "active" | "suspended";
    max_devices: number;
    expires_at: number | null;
    created_at: number;
    playlist_count: number;
    channel_count: number;
    device_count: number;
    session_count: number;
  }>;

  const users: AdminUserSummary[] = userRows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    maxDevices: u.max_devices,
    expiresAt: u.expires_at,
    createdAt: u.created_at,
    isDemo: u.id === DEMO_USER_ID,
    playlistCount: u.playlist_count,
    channelCount: u.channel_count,
    deviceCount: u.device_count,
    activeSessionCount: u.session_count,
  }));

  const sessionRows = db
    .prepare(
      `SELECT s.token, s.user_id, u.name as user_name, u.email as user_email, s.device_label, s.created_at, s.expires_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.expires_at > ?
       ORDER BY s.created_at DESC
       LIMIT 100`
    )
    .all(now) as unknown as Array<{
    token: string;
    user_id: string;
    user_name: string;
    user_email: string;
    device_label: string;
    created_at: number;
    expires_at: number;
  }>;

  const sessions: AdminSessionRecord[] = sessionRows.map((s) => ({
    token: s.token,
    tokenPrefix: `${s.token.slice(0, 8)}...`,
    userId: s.user_id,
    userName: s.user_name,
    userEmail: s.user_email,
    deviceLabel: s.device_label,
    createdAt: s.created_at,
    expiresAt: s.expires_at,
  }));

  const globalDeviceRows = db
    .prepare(
      `SELECT d.id, d.user_id, u.name as user_name, u.email as user_email, d.name, d.platform, d.model, d.last_active, d.status, d.ip_masked
       FROM devices d
       INNER JOIN users u ON u.id = d.user_id
       ORDER BY d.created_at DESC
       LIMIT 150`
    )
    .all() as unknown as Array<{
    id: string;
    user_id: string;
    user_name: string;
    user_email: string;
    name: string;
    platform: "android_tv" | "android_mobile" | "web";
    model: string;
    last_active: string;
    status: "online" | "idle";
    ip_masked: string;
  }>;

  const globalDevices: AdminGlobalDeviceRecord[] = globalDeviceRows.map((d) => ({
    id: d.id,
    userId: d.user_id,
    userName: d.user_name,
    userEmail: d.user_email,
    name: d.name,
    platform: d.platform,
    model: d.model,
    lastActive: d.last_active,
    status: d.status,
    ipMasked: d.ip_masked,
  }));

  const globalPlaylistRows = db
    .prepare("SELECT * FROM playlists WHERE is_global = 1 ORDER BY created_at DESC")
    .all() as unknown as StoredPlaylistRow[];

  const globalPlaylists: PlaylistSource[] = globalPlaylistRows.map((p) => ({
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
    isGlobal: true,
  }));

  return {
    metrics: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      activeSessions,
      totalPlaylists,
      totalChannels,
      totalVod,
      totalDevices,
      epg: getEpgStats(),
      dbSizeKb,
    },
    users,
    sessions,
    globalDevices,
    globalPlaylists,
    settings: getPlatformSettings(),
  };
}

export function adminUpdateUser(
  targetUserId: string,
  updates: {
    name?: string;
    role?: "admin" | "user";
    status?: "active" | "suspended";
    maxDevices?: number;
    expiresAt?: number | null;
    newPasswordHash?: string;
  }
) {
  const db = getDb();
  const current = getUserById(targetUserId);
  if (!current) throw new Error("Usuário não encontrado.");

  const nextName = updates.name?.trim() || current.name;
  const nextRole = updates.role ?? current.role;
  const nextStatus = updates.status ?? current.status;
  const nextMaxDevices =
    typeof updates.maxDevices === "number" && updates.maxDevices > 0
      ? Math.min(50, Math.round(updates.maxDevices))
      : current.max_devices;
  const nextExpiresAt =
    updates.expiresAt === undefined ? current.expires_at : updates.expiresAt;
  const nextPass = updates.newPasswordHash ?? current.password_hash;

  db.prepare(`
    UPDATE users
    SET name = ?, role = ?, status = ?, max_devices = ?, expires_at = ?, password_hash = ?
    WHERE id = ?
  `).run(
    nextName,
    nextRole,
    nextStatus,
    nextMaxDevices,
    nextExpiresAt,
    nextPass,
    targetUserId
  );

  // Se foi suspenso, derruba imediatamente todas as sessões ativas (web, celular, Chromecast)
  if (nextStatus === "suspended") {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetUserId);
  }
}

export function adminDeleteUser(targetUserId: string) {
  const db = getDb();
  if (targetUserId === DEMO_USER_ID) {
    throw new Error("A conta Demo padrão não pode ser excluída.");
  }
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM user_favorites WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM user_category_prefs WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM user_watch_history WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM devices WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM playlists WHERE user_id = ?").run(targetUserId);
    db.prepare("DELETE FROM users WHERE id = ?").run(targetUserId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function adminRevokeAnyDevice(deviceId: string) {
  const db = getDb();
  db.prepare("DELETE FROM devices WHERE id = ?").run(deviceId);
}
