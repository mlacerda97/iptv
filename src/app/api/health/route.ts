import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    getDb();
    return Response.json({ ok: true, service: "lumina-tv", ts: Date.now() });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
