import { NextRequest } from "next/server";
import {
  toggleFavorite,
  updateCategoryPref,
  upsertWatchHistory,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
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
        body.mediaKey,
        body.mediaType === "live" ? "live" : "vod"
      );
      return Response.json({ saved });
    }

    if (body.action === "category" && body.category && body.field) {
      const pref = updateCategoryPref(body.category, body.field);
      return Response.json({ pref });
    }

    if (
      body.action === "history" &&
      body.mediaKey &&
      body.title &&
      typeof body.positionSeconds === "number" &&
      typeof body.durationSeconds === "number"
    ) {
      upsertWatchHistory({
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
