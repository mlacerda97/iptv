import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { getSessionUser, UserRecord } from "@/lib/db";

export const SESSION_COOKIE_NAME = "lumina_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function generatePairingCode(): string {
  const part1 = crypto.randomInt(100, 1000);
  const part2 = crypto.randomInt(100, 1000);
  return `${part1}-${part2}`;
}

export function buildSessionCookieHeader(token: string, maxAgeSec = 30 * 24 * 3600): string {
  const secure = process.env.NODE_ENV === "production" && process.env.LUMINA_ALLOW_HTTP_COOKIE !== "1";
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function extractSessionToken(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieVal = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return cookieVal?.trim() || null;
}

export function getRequestUser(request: NextRequest): UserRecord | null {
  const token = extractSessionToken(request);
  if (!token) return null;
  return getSessionUser(token);
}

export function requireAdmin(
  request: NextRequest
): { user: UserRecord; error?: never } | { user?: never; error: Response } {
  const user = getRequestUser(request);
  if (!user) {
    return {
      error: Response.json({ error: "Faça login para acessar o painel admin." }, { status: 401 }),
    };
  }
  if (user.role !== "admin") {
    return {
      error: Response.json(
        { error: "Acesso restrito a administradores da plataforma." },
        { status: 403 }
      ),
    };
  }
  return { user };
}
