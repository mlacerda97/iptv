import { NextRequest } from "next/server";
import {
  buildClearSessionCookieHeader,
  extractSessionToken,
} from "@/lib/auth";
import { deleteSession } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const token = extractSessionToken(request);
  if (token) {
    deleteSession(token);
  }
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: { "Set-Cookie": buildClearSessionCookieHeader() },
    }
  );
}
