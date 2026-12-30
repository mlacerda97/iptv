import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import {
  deletePlaylistById,
  getBootstrapData,
  getPlaylistRowById,
  saveImportedPlaylist,
} from "@/lib/db";
import { fetchRemoteM3U, parseM3UIntoMedia } from "@/lib/m3uServer";
import { syncXtreamServer } from "@/lib/xtreamClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const { id } = await context.params;
    deletePlaylistById(user.id, id);
    return Response.json({ bootstrap: getBootstrapData(user.id) });
  } catch (err) {
    console.error("[DELETE /api/playlists/[id]]", err);
    return Response.json({ error: "Erro ao remover lista." }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const { id } = await context.params;
    const row = getPlaylistRowById(user.id, id);
    if (!row) {
      return Response.json({ error: "Lista não encontrada." }, { status: 404 });
    }

    if (row.type === "m3u_url" && row.source_url) {
      const content = await fetchRemoteM3U(row.source_url);
      const { channels, vodItems } = parseM3UIntoMedia(content, row.id);
      saveImportedPlaylist({
        id: row.id,
        userId: user.id,
        name: row.name,
        type: "m3u_url",
        sourceLabel: row.source_label,
        sourceUrl: row.source_url,
        epgUrl: row.epg_url ?? undefined,
        channels,
        vodItems,
      });

      return Response.json({
        message: `Lista "${row.name}" atualizada (${channels.length} canais, ${vodItems.length} VOD).`,
        bootstrap: getBootstrapData(user.id),
      });
    }

    if (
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
        userId: user.id,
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

      return Response.json({
        message: `Xtream "${row.name}" ressincronizado (${result.channels.length} canais, ${result.vodItems.length} VOD).`,
        bootstrap: getBootstrapData(user.id),
      });
    }

    return Response.json(
      { error: "Esta lista não possui origem remota para ressincronização." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[POST /api/playlists/[id]]", err);
    const msg = err instanceof Error ? err.message : "Erro ao sincronizar lista.";
    return Response.json({ error: msg }, { status: 400 });
  }
}
