import { NextRequest } from "next/server";
import { getRequestUser } from "@/lib/auth";
import { getBootstrapData } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) {
      return Response.json(
        { authenticated: false, user: null },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const data = getBootstrapData(user.id);
    return Response.json(
      { authenticated: true, ...data },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    console.error("[GET /api/bootstrap]", err);
    return Response.json(
      { error: "Erro ao carregar dados do banco local." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
