import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getBootstrapData, saveEpgPrograms, saveImportedPlaylist } from "@/lib/db";
import { fetchAndParseXmltvUrl } from "@/lib/epgParser";
import { fetchRemoteM3U, parseM3UIntoMedia } from "@/lib/m3uServer";
import { syncXtreamServer } from "@/lib/xtreamClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function trySyncEpg(epgUrl?: string): Promise<string> {
  const trimmed = epgUrl?.trim();
  if (!trimmed) return "";
  try {
    const parsed = await fetchAndParseXmltvUrl(trimmed);
    if (parsed.programs.length > 0) {
      saveEpgPrograms(trimmed, parsed.programs);
      return ` EPG XMLTV sincronizado (${parsed.programs.length} programas ativos).`;
    }
    return "";
  } catch {
    return " (Lista salva, mas não foi possível baixar a URL de EPG agora.)";
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) {
      return Response.json({ error: "Faça login para importar listas." }, { status: 401 });
    }

    const body = (await request.json()) as {
      mode?: "m3u_text" | "m3u_url" | "xtream";
      name?: string;
      m3uContent?: string;
      m3uUrl?: string;
      epgUrl?: string;
      xtreamHost?: string;
      xtreamUser?: string;
      xtreamPass?: string;
    };

    const mode = body.mode;
    const playlistId = `pl-${Date.now()}`;

    if (mode === "m3u_text") {
      const content = body.m3uContent?.trim();
      if (!content) {
        return Response.json(
          { error: "Cole o conteúdo M3U/M3U8 ou envie um arquivo .m3u." },
          { status: 400 }
        );
      }

      const { channels, vodItems, totalFound } = parseM3UIntoMedia(content, playlistId);
      if (totalFound === 0) {
        return Response.json(
          { error: "Nenhuma entrada válida (#EXTINF + URL) encontrada no texto M3U." },
          { status: 400 }
        );
      }

      saveImportedPlaylist({
        id: playlistId,
        userId: user.id,
        name: body.name?.trim() || `Lista M3U (${channels.length} canais)`,
        type: "m3u_file",
        sourceLabel: "upload://lista-importada.m3u",
        epgUrl: body.epgUrl?.trim() || undefined,
        channels,
        vodItems,
      });

      const cappedNote =
        totalFound > channels.length + vodItems.length
          ? ` (mostrando os primeiros ${channels.length} canais e ${vodItems.length} VOD de ${totalFound} encontrados)`
          : "";

      const epgNote = await trySyncEpg(body.epgUrl);

      return Response.json({
        message: `${channels.length} canais e ${vodItems.length} títulos VOD importados e salvos no banco${cappedNote}.${epgNote}`,
        bootstrap: getBootstrapData(user.id),
      });
    }

    if (mode === "m3u_url") {
      const url = body.m3uUrl?.trim();
      if (!url) {
        return Response.json(
          { error: "Informe a URL completa da lista M3U/M3U8." },
          { status: 400 }
        );
      }

      const content = await fetchRemoteM3U(url);
      const { channels, vodItems, totalFound } = parseM3UIntoMedia(content, playlistId);
      if (totalFound === 0) {
        return Response.json(
          { error: "A URL respondeu, mas não contém entradas #EXTINF válidas." },
          { status: 400 }
        );
      }

      saveImportedPlaylist({
        id: playlistId,
        userId: user.id,
        name: body.name?.trim() || "Lista M3U Remota",
        type: "m3u_url",
        sourceLabel: url,
        sourceUrl: url,
        epgUrl: body.epgUrl?.trim() || undefined,
        channels,
        vodItems,
      });

      const cappedNote =
        totalFound > channels.length + vodItems.length
          ? ` (indexados ${channels.length} canais e ${vodItems.length} VOD de ${totalFound})`
          : "";

      const epgNote = await trySyncEpg(body.epgUrl);

      return Response.json({
        message: `Lista baixada via servidor (sem CORS)! ${channels.length} canais e ${vodItems.length} VOD salvos${cappedNote}.${epgNote}`,
        bootstrap: getBootstrapData(user.id),
      });
    }

    if (mode === "xtream") {
      const host = body.xtreamHost?.trim();
      const username = body.xtreamUser?.trim();
      const password = body.xtreamPass?.trim();

      if (!host || !username || !password) {
        return Response.json(
          { error: "Preencha Host, Usuário e Senha do servidor Xtream Codes." },
          { status: 400 }
        );
      }

      const result = await syncXtreamServer({
        playlistId,
        host,
        username,
        password,
      });

      saveImportedPlaylist({
        id: playlistId,
        userId: user.id,
        name:
          body.name?.trim() ||
          `Xtream · ${result.host.replace(/^https?:\/\//, "")}`,
        type: "xtream",
        sourceLabel: `${result.host} (usuário: ${username})`,
        xtreamHost: result.host,
        xtreamUser: username,
        xtreamPassEnc: encryptSecret(password),
        epgUrl: body.epgUrl?.trim() || undefined,
        accountInfo: result.accountInfo,
        channels: result.channels,
        vodItems: result.vodItems,
      });

      const epgNote = await trySyncEpg(body.epgUrl);

      return Response.json({
        message: `Xtream conectado! ${result.channels.length} canais ao vivo e ${result.vodItems.length} títulos VOD importados (total no servidor: ${result.totals.liveTotal} canais, ${result.totals.movieTotal} filmes, ${result.totals.seriesTotal} séries).${epgNote}`,
        bootstrap: getBootstrapData(user.id),
      });
    }

    return Response.json(
      { error: "Modo de importação inválido." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[POST /api/playlists/import]", err);
    const message =
      err instanceof Error ? err.message : "Erro ao importar lista.";
    return Response.json({ error: message }, { status: 400 });
  }
}
