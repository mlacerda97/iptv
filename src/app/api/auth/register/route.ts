import { NextRequest } from "next/server";
import {
  buildSessionCookieHeader,
  generateSessionToken,
  hashPassword,
  SESSION_TTL_MS,
} from "@/lib/auth";
import {
  createSession,
  createUser,
  findUserByEmail,
  getBootstrapData,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      password?: string;
    };

    const name = body.name?.trim() || "";
    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";

    if (!email || !email.includes("@")) {
      return Response.json(
        { error: "Informe um e-mail válido." },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return Response.json(
        { error: "A senha precisa ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }
    if (findUserByEmail(email)) {
      return Response.json(
        { error: "Já existe uma conta cadastrada com este e-mail." },
        { status: 409 }
      );
    }

    const user = createUser({
      email,
      name: name || email.split("@")[0],
      passwordHash: hashPassword(password),
    });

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
        status: 201,
        headers: { "Set-Cookie": buildSessionCookieHeader(token) },
      }
    );
  } catch (err) {
    console.error("[POST /api/auth/register]", err);
    return Response.json(
      { error: "Não foi possível criar a conta agora." },
      { status: 500 }
    );
  }
}
