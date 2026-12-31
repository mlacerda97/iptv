import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { ensureDailySyncScheduler, runGlobalDailySync } from "@/lib/dailySync";
import {
  deleteGlobalPlaylistById,
  deleteOfflineChannelsByIds,
  getPlatformAdminOverview,
  listGlobalChannelsForHealthCheck,
  listGlobalVodForHealthCheck,
  saveEpgPrograms,
  saveImportedPlaylist,
  updatePlatformSettings,
} from "@/lib/db";
import { checkChannelsInBatches } from "@/lib/streamHealth";
import { fetchAndParseXmltvUrl } from "@/lib/epgParser";
import { fetchRemoteM3U, parseM3UIntoMedia } from "@/lib/m3uServer";
import { syncXtreamServer } from "@/lib/xtreamClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  ensureDailySyncScheduler();

  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const contentType = request.headers.get("content-type") || "";

    // Upload direto de arquivo .m3u / .m3u8 via FormData (suporta arquivos grandes sem overhead de JSON)
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      const rawName = String(form.get("name") || "").trim();
      const epgUrl = String(form.get("epgUrl") || "").trim() || undefined;

      if (!(file instanceof File) || file.size === 0) {
        return Response.json(
          { error: "Selecione um arquivo .m3u ou .m3u8 válido." },
          { status: 400 }
        );
      }

      const content = await file.text();
      const playlistId = `pl-global-${Date.now()}`;
      const { channels, vodItems, totalFound } = parseM3UIntoMedia(content, playlistId);

      if (totalFound === 0) {
        return Response.json(
          { error: "Nenhuma entrada #EXTINF válida foi encontrada neste arquivo." },
          { status: 400 }
        );
      }

      const fallbackName = file.name.replace(/\.(m3u8?|txt)$/i, "") || "Lista M3U8 Global";
      saveImportedPlaylist({
        id: playlistId,
        userId: guard.user.id,
        isGlobal: true,
        name: rawName || fallbackName,
        type: "m3u_file",
        sourceLabel: `arquivo://${file.name}`,
        epgUrl,
        channels,
        vodItems,
      });

      let epgNote = "";
      if (epgUrl) {
        try {
          const parsed = await fetchAndParseXmltvUrl(epgUrl);
          if (parsed.programs.length > 0) {
            saveEpgPrograms(epgUrl, parsed.programs);
            epgNote = ` EPG sincronizado (${parsed.programs.length} programas).`;
          }
        } catch {
          epgNote = " (EPG indisponível no momento.)";
        }
      }

      const cappedNote =
        totalFound > channels.length + vodItems.length
          ? ` (indexados ${channels.length} canais e ${vodItems.length} VOD de ${totalFound} encontrados)`
          : "";

      return Response.json({
        message: `Arquivo "${file.name}" publicado para todos os usuários! ${channels.length} canais e ${vodItems.length} títulos VOD salvos${cappedNote}.${epgNote}`,
        overview: getPlatformAdminOverview(),
      });
    }

    const body = (await request.json()) as {
      action?: "import_global" | "sync_all" | "settings" | "prune_offline";
      playlistId?: string;
      includeVod?: boolean;
      mode?: "m3u_text" | "m3u_url" | "xtream";
      name?: string;
      m3uContent?: string;
      m3uUrl?: string;
      epgUrl?: string;
      xtreamHost?: string;
      xtreamUser?: string;
      xtreamPass?: string;
      allowUserPlaylists?: boolean;
      dailySyncEnabled?: boolean;
      dailySyncHour?: string;
    };

    if (body.action === "settings") {
      updatePlatformSettings({
        allowUserPlaylists: body.allowUserPlaylists,
        dailySyncEnabled: body.dailySyncEnabled,
        dailySyncHour: body.dailySyncHour,
      });
      return Response.json({
        message: "Configurações da plataforma atualizadas.",
        overview: getPlatformAdminOverview(),
      });
    }

    if (body.action === "prune_offline") {
      const chTargets = listGlobalChannelsForHealthCheck(body.playlistId).map((c) => ({
        id: c.id,
        streamUrl: c.streamUrl,
        kind: "live" as const,
      }));
      const vodTargets =
        body.includeVod !== false
          ? listGlobalVodForHealthCheck(body.playlistId).map((v) => ({
              id: v.id,
              streamUrl: v.streamUrl,
              kind: "vod" as const,
            }))
          : [];

      if (chTargets.length === 0 && vodTargets.length === 0) {
        return Response.json({
          message: "Nenhum canal ou título VOD global cadastrado para verificar.",
          overview: getPlatformAdminOverview(),
        });
      }

      const [chResult, vodResult] = await Promise.all([
        checkChannelsInBatches(chTargets, 40),
        checkChannelsInBatches(vodTargets, 40),
      ]);

      deleteOfflineChannelsByIds(chResult.offlineIds, vodResult.offlineIds);

      const parts: string[] = [];
      if (chTargets.length > 0) {
        parts.push(
          `Canais: ${chResult.onlineIds.length} online / ${chResult.offlineIds.length} removidos`
        );
      }
      if (vodTargets.length > 0) {
        parts.push(
          `Filmes & Séries: ${vodResult.onlineIds.length} online / ${vodResult.offlineIds.length} removidos`
        );
      }

      return Response.json({
        message: `Limpeza concluída! ${parts.join(" · ")}.`,
        channelsOnline: chResult.onlineIds.length,
        channelsRemoved: chResult.offlineIds.length,
        vodOnline: vodResult.onlineIds.length,
        vodRemoved: vodResult.offlineIds.length,
        overview: getPlatformAdminOverview(),
      });
    }

    if (body.action === "sync_all") {
      const report = await runGlobalDailySync();
      return Response.json({
        message: `Atualização diária executada! ${report.syncedPlaylists} fonte(s) remota(s) sincronizada(s) (${report.totalChannels} canais, ${report.totalVod} VOD).`,
        report,
        overview: getPlatformAdminOverview(),
      });
    }

    if (body.action === "import_global") {
      const playlistId = `pl-global-${Date.now()}`;
      const mode = body.mode;

      const tryEpg = async () => {
        if (!body.epgUrl?.trim()) return "";
        try {
          const parsed = await fetchAndParseXmltvUrl(body.epgUrl.trim());
          if (parsed.programs.length > 0) {
            saveEpgPrograms(body.epgUrl.trim(), parsed.programs);
            return ` EPG XMLTV sincronizado (${parsed.programs.length} programas).`;
          }
          return "";
        } catch {
          return " (EPG indisponível no momento.)";
        }
      };

      if (mode === "m3u_text") {
        const content = body.m3uContent?.trim();
        if (!content) {
          return Response.json({ error: "Cole o texto M3U ou envie um arquivo." }, { status: 400 });
        }
        const { channels, vodItems, totalFound } = parseM3UIntoMedia(content, playlistId);
        if (totalFound === 0) {
          return Response.json({ error: "Nenhuma entrada #EXTINF válida encontrada." }, { status: 400 });
        }
        saveImportedPlaylist({
          id: playlistId,
          userId: guard.user.id,
          isGlobal: true,
          name: body.name?.trim() || `Catálogo Global (${channels.length} canais)`,
          type: "m3u_file",
          sourceLabel: "global://catalogo-plataforma.m3u",
          epgUrl: body.epgUrl?.trim() || undefined,
          channels,
          vodItems,
        });
        const epgNote = await tryEpg();
        return Response.json({
          message: `Publicado para TODOS os usuários! ${channels.length} canais e ${vodItems.length} títulos VOD adicionados ao catálogo global.${epgNote}`,
          overview: getPlatformAdminOverview(),
        });
      }

      if (mode === "m3u_url") {
        const url = body.m3uUrl?.trim();
        if (!url) {
          return Response.json({ error: "Informe a URL M3U/M3U8." }, { status: 400 });
        }
        const content = await fetchRemoteM3U(url);
        const { channels, vodItems, totalFound } = parseM3UIntoMedia(content, playlistId);
        if (totalFound === 0) {
          return Response.json({ error: "A URL não contém entradas #EXTINF válidas." }, { status: 400 });
        }
        saveImportedPlaylist({
          id: playlistId,
          userId: guard.user.id,
          isGlobal: true,
          name: body.name?.trim() || "Catálogo Global Remoto (M3U)",
          type: "m3u_url",
          sourceLabel: url,
          sourceUrl: url,
          epgUrl: body.epgUrl?.trim() || undefined,
          channels,
          vodItems,
        });
        const epgNote = await tryEpg();
        return Response.json({
          message: `Fonte global conectada com atualização diária! ${channels.length} canais e ${vodItems.length} VOD disponíveis para todos os usuários.${epgNote}`,
          overview: getPlatformAdminOverview(),
        });
      }

      if (mode === "xtream") {
        const host = body.xtreamHost?.trim();
        const username = body.xtreamUser?.trim();
        const password = body.xtreamPass?.trim();
        if (!host || !username || !password) {
          return Response.json(
            { error: "Preencha Host, Usuário e Senha Xtream Codes." },
            { status: 400 }
          );
        }
        const result = await syncXtreamServer({ playlistId, host, username, password });
        saveImportedPlaylist({
          id: playlistId,
          userId: guard.user.id,
          isGlobal: true,
          name: body.name?.trim() || `Catálogo Global · ${result.host.replace(/^https?:\/\//, "")}`,
          type: "xtream",
          sourceLabel: `${result.host} (Global)`,
          xtreamHost: result.host,
          xtreamUser: username,
          xtreamPassEnc: encryptSecret(password),
          epgUrl: body.epgUrl?.trim() || undefined,
          accountInfo: result.accountInfo,
          channels: result.channels,
          vodItems: result.vodItems,
        });
        const epgNote = await tryEpg();
        return Response.json({
          message: `Fonte Xtream global publicada para todos os usuários! ${result.channels.length} canais e ${result.vodItems.length} VOD indexados.${epgNote}`,
          overview: getPlatformAdminOverview(),
        });
      }
    }

    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/admin/catalog]", err);
    const msg = err instanceof Error ? err.message : "Erro ao atualizar catálogo global.";
    return Response.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  const playlistId = request.nextUrl.searchParams.get("playlistId");
  if (!playlistId) {
    return Response.json({ error: "playlistId obrigatório." }, { status: 400 });
  }
  deleteGlobalPlaylistById(playlistId);
  return Response.json({
    message: "Fonte global removida da plataforma.",
    overview: getPlatformAdminOverview(),
  });
}
