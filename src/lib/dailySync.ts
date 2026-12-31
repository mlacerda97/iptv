import { decryptSecret } from "@/lib/crypto";
import {
  getAllRemoteGlobalPlaylists,
  getPlatformSettings,
  saveEpgPrograms,
  saveImportedPlaylist,
  updatePlatformSettings,
} from "@/lib/db";
import { fetchAndParseXmltvUrl } from "@/lib/epgParser";
import { fetchRemoteM3U, parseM3UIntoMedia } from "@/lib/m3uServer";
import { syncXtreamServer } from "@/lib/xtreamClient";

declare global {
  var __luminaDailySchedulerStarted: boolean | undefined;
  var __luminaSyncInProgress: boolean | undefined;
}

export interface DailySyncReport {
  syncedPlaylists: number;
  failedPlaylists: number;
  totalChannels: number;
  totalVod: number;
  epgProgramsSynced: number;
  timestamp: string;
}

export async function runGlobalDailySync(): Promise<DailySyncReport> {
  if (globalThis.__luminaSyncInProgress) {
    return {
      syncedPlaylists: 0,
      failedPlaylists: 0,
      totalChannels: 0,
      totalVod: 0,
      epgProgramsSynced: 0,
      timestamp: new Date().toISOString(),
    };
  }

  globalThis.__luminaSyncInProgress = true;
  let syncedPlaylists = 0;
  let failedPlaylists = 0;
  let totalChannels = 0;
  let totalVod = 0;
  let epgProgramsSynced = 0;

  try {
    const remotes = getAllRemoteGlobalPlaylists();
    for (const row of remotes) {
      try {
        if (row.type === "m3u_url" && row.source_url) {
          const content = await fetchRemoteM3U(row.source_url);
          const { channels, vodItems } = parseM3UIntoMedia(content, row.id);
          saveImportedPlaylist({
            id: row.id,
            userId: row.user_id,
            isGlobal: true,
            name: row.name,
            type: "m3u_url",
            sourceLabel: row.source_label,
            sourceUrl: row.source_url,
            epgUrl: row.epg_url ?? undefined,
            channels,
            vodItems,
          });
          totalChannels += channels.length;
          totalVod += vodItems.length;
          syncedPlaylists++;
        } else if (
          row.type === "xtream" &&
          row.xtream_host &&
          row.xtream_user &&
          row.xtream_pass_enc
        ) {
          const password = decryptSecret(row.xtream_pass_enc);
          const result = await syncXtreamServer({
            playlistId: row.id,
            host: row.xtream_host,
            username: row.xtream_user,
            password,
          });
          saveImportedPlaylist({
            id: row.id,
            userId: row.user_id,
            isGlobal: true,
            name: row.name,
            type: "xtream",
            sourceLabel: row.source_label,
            xtreamHost: result.host,
            xtreamUser: row.xtream_user,
            xtreamPassEnc: row.xtream_pass_enc,
            epgUrl: row.epg_url ?? undefined,
            accountInfo: result.accountInfo,
            channels: result.channels,
            vodItems: result.vodItems,
          });
          totalChannels += result.channels.length;
          totalVod += result.vodItems.length;
          syncedPlaylists++;
        }

        if (row.epg_url) {
          try {
            const parsedEpg = await fetchAndParseXmltvUrl(row.epg_url);
            if (parsedEpg.programs.length > 0) {
              saveEpgPrograms(row.epg_url, parsedEpg.programs);
              epgProgramsSynced += parsedEpg.programs.length;
            }
          } catch {
            // Não falha a lista se apenas o EPG estiver temporariamente fora
          }
        }
      } catch (err) {
        console.error(`[DailySync] Erro na fonte global ${row.id}:`, err);
        failedPlaylists++;
      }
    }

    const stamp = new Date().toISOString();
    updatePlatformSettings({ lastDailySyncAt: stamp });

    return {
      syncedPlaylists,
      failedPlaylists,
      totalChannels,
      totalVod,
      epgProgramsSynced,
      timestamp: stamp,
    };
  } finally {
    globalThis.__luminaSyncInProgress = false;
  }
}

/**
 * Agendador leve em processo para atualização diária automática (a cada 24h)
 * quando rodando em servidor/Docker 24h.
 */
export function ensureDailySyncScheduler() {
  if (globalThis.__luminaDailySchedulerStarted) return;
  globalThis.__luminaDailySchedulerStarted = true;

  const CHECK_INTERVAL_MS = 30 * 60 * 1000; // verifica a cada 30 minutos
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  const timer = setInterval(() => {
    try {
      const settings = getPlatformSettings();
      if (!settings.dailySyncEnabled) return;

      const lastTs = settings.lastDailySyncAt
        ? Date.parse(settings.lastDailySyncAt)
        : 0;
      if (!Number.isFinite(lastTs) || Date.now() - lastTs >= ONE_DAY_MS) {
        void runGlobalDailySync();
      }
    } catch {
      // ignora erro transitório
    }
  }, CHECK_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
