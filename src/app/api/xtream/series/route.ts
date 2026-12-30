import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { getPlaylistRowById } from "@/lib/db";
import { fetchXtreamSeriesEpisodes } from "@/lib/xtreamClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const playlistId = request.nextUrl.searchParams.get("playlistId");
    const seriesId = request.nextUrl.searchParams.get("seriesId");

    if (!playlistId || !seriesId) {
      return Response.json(
        { error: "Parâmetros playlistId e seriesId são obrigatórios." },
        { status: 400 }
      );
    }

    const row = getPlaylistRowById(user.id, playlistId);
    if (
      !row ||
      row.type !== "xtream" ||
      !row.xtream_host ||
      !row.xtream_user ||
      !row.xtream_pass_enc
    ) {
      return Response.json(
        { error: "Servidor Xtream não encontrado para esta série." },
        { status: 404 }
      );
    }

    const password = decryptSecret(row.xtream_pass_enc);
    const episodes = await fetchXtreamSeriesEpisodes({
      host: row.xtream_host,
      username: row.xtream_user,
      password,
      seriesId,
    });

    return Response.json({ episodes });
  } catch (err) {
    console.error("[GET /api/xtream/series]", err);
    return Response.json(
      { error: "Não foi possível carregar os episódios desta série." },
      { status: 502 }
    );
  }
}
