import { NextRequest } from "next/server";
import {
  buildSessionCookieHeader,
  generateSessionToken,
  SESSION_TTL_MS,
  verifyPassword,
} from "@/lib/auth";
import {
  createSession,
  DEMO_USER_ID,
  findUserByEmail,
  getBootstrapData,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";

    if (!email || !password) {
      return Response.json(
        { error: "Informe e-mail e senha." },
        { status: 400 }
      );
    }

    const user = findUserByEmail(email);
    if (!user || user.id === DEMO_USER_ID || !verifyPassword(password, user.password_hash)) {
      return Response.json(
        { error: "E-mail ou senha incorretos." },
        { status: 401 }
      );
    }

    if (user.status !== "active") {
      return Response.json(
        { error: "Esta conta está suspensa. Entre em contato com o administrador." },
        { status: 403 }
      );
    }

    if (user.expires_at && user.expires_at <= Date.now()) {
      return Response.json(
        { error: "O acesso desta conta expirou. Renove com o administrador." },
        { status: 403 }
      );
    }

    const token = generateSessionToken();
    createSession({
      token,
      userId: user.id,
      deviceLabel: "Web / App",
      ttlMs: SESSION_TTL_MS,
    });

    return Response.json(
      {
        authenticated: true,
        bootstrap: getBootstrapData(user.id),
      },
      {
        status: 200,
        headers: { "Set-Cookie": buildSessionCookieHeader(token) },
      }
    );
  } catch (err) {
    console.error("[POST /api/auth/login]", err);
    return Response.json(
      { error: "Erro ao fazer login." },
      { status: 500 }
    );
  }
}
