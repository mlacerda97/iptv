import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import {
  toggleFavorite,
  updateCategoryPref,
  upsertWatchHistory,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const body = (await request.json()) as {
      action?: "favorite" | "category" | "history";
      mediaKey?: string;
      mediaType?: "live" | "vod" | "movie" | "series";
      category?: string;
      field?: "visible" | "pin_protected";
      title?: string;
      positionSeconds?: number;
      durationSeconds?: number;
    };

    if (body.action === "favorite" && body.mediaKey && body.mediaType) {
      const saved = toggleFavorite(
        user.id,
        body.mediaKey,
        body.mediaType === "live" ? "live" : "vod"
      );
      return Response.json({ saved });
    }

    if (body.action === "category" && body.category && body.field) {
      const pref = updateCategoryPref(user.id, body.category, body.field);
      return Response.json({ pref });
    }

    if (
      body.action === "history" &&
      body.mediaKey &&
      body.title &&
      typeof body.positionSeconds === "number" &&
      typeof body.durationSeconds === "number"
    ) {
      upsertWatchHistory(user.id, {
        mediaKey: body.mediaKey,
        mediaType: body.mediaType === "series" ? "series" : "movie",
        title: body.title,
        positionSeconds: body.positionSeconds,
        durationSeconds: body.durationSeconds,
      });
      return Response.json({ ok: true });
    }

    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/preferences]", err);
    return Response.json(
      { error: "Erro ao salvar preferência." },
      { status: 500 }
    );
  }
}
