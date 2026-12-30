import {
  buildSessionCookieHeader,
  generateSessionToken,
  SESSION_TTL_MS,
} from "@/lib/auth";
import { createSession, DEMO_USER_ID, getBootstrapData, getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    getDb(); // garante seed do usuário demo
    const token = generateSessionToken();
    createSession({
      token,
      userId: DEMO_USER_ID,
      deviceLabel: "Sessão Demo",
      ttlMs: SESSION_TTL_MS,
    });

    return Response.json(
      {
        authenticated: true,
        bootstrap: getBootstrapData(DEMO_USER_ID),
      },
      {
        status: 200,
        headers: { "Set-Cookie": buildSessionCookieHeader(token) },
      }
    );
  } catch (err) {
    console.error("[POST /api/auth/demo]", err);
    return Response.json(
      { error: "Erro ao iniciar sessão demo." },
      { status: 500 }
    );
  }
}
