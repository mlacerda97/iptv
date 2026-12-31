import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  adminRevokeAnyDevice,
  deleteSession,
  getPlatformAdminOverview,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: NextRequest) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const token = request.nextUrl.searchParams.get("token");
    const deviceId = request.nextUrl.searchParams.get("deviceId");

    if (token) {
      deleteSession(token);
      return Response.json({
        message: "Sessão encerrada com sucesso.",
        overview: getPlatformAdminOverview(),
      });
    }

    if (deviceId) {
      adminRevokeAnyDevice(deviceId);
      return Response.json({
        message: "Dispositivo desconectado com sucesso.",
        overview: getPlatformAdminOverview(),
      });
    }

    return Response.json(
      { error: "Informe token ou deviceId." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[DELETE /api/admin/sessions]", err);
    return Response.json(
      { error: "Erro ao revogar acesso." },
      { status: 500 }
    );
  }
}
