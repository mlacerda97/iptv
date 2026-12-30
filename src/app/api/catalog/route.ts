import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { queryCatalog } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const sp = request.nextUrl.searchParams;
    const rawType = sp.get("type") || "live";
    const type: "live" | "movie" | "series" =
      rawType === "movie" || rawType === "series" ? rawType : "live";

    const category = sp.get("category") || undefined;
    const q = sp.get("q") || undefined;
    const favoritesOnly = sp.get("favoritesOnly") === "1";
    const limit = Number(sp.get("limit") || 150);
    const offset = Number(sp.get("offset") || 0);

    const result = queryCatalog(user.id, {
      type,
      category,
      q,
      favoritesOnly,
      limit: Number.isFinite(limit) ? limit : 150,
      offset: Number.isFinite(offset) ? offset : 0,
    });

    return Response.json(result);
  } catch (err) {
    console.error("[GET /api/catalog]", err);
    return Response.json(
      { error: "Erro ao consultar catálogo paginado." },
      { status: 500 }
    );
  }
}
