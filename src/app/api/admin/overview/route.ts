import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getPlatformAdminOverview } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const overview = getPlatformAdminOverview();
    return Response.json({
      admin: {
        id: guard.user.id,
        name: guard.user.name,
        email: guard.user.email,
      },
      ...overview,
    });
  } catch (err) {
    console.error("[GET /api/admin/overview]", err);
    return Response.json(
      { error: "Erro ao carregar painel da plataforma." },
      { status: 500 }
    );
  }
}
