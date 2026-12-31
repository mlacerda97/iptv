import { NextRequest } from "next/server";
import { hashPassword, requireAdmin } from "@/lib/auth";
import {
  adminDeleteUser,
  adminUpdateUser,
  getPlatformAdminOverview,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      name?: string;
      role?: "admin" | "user";
      status?: "active" | "suspended";
      maxDevices?: number;
      expiresDays?: number | null;
      clearExpiration?: boolean;
      newPassword?: string;
    };

    if (id === guard.user.id && body.status === "suspended") {
      return Response.json(
        { error: "Você não pode suspender a própria conta logada." },
        { status: 400 }
      );
    }

    if (body.newPassword && body.newPassword.length < 6) {
      return Response.json(
        { error: "A nova senha deve ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }

    let expiresAt: number | null | undefined = undefined;
    if (body.clearExpiration) {
      expiresAt = null;
    } else if (typeof body.expiresDays === "number" && body.expiresDays > 0) {
      expiresAt = Date.now() + body.expiresDays * 24 * 60 * 60 * 1000;
    }

    adminUpdateUser(id, {
      name: body.name,
      role: body.role,
      status: body.status,
      maxDevices: body.maxDevices,
      expiresAt,
      newPasswordHash: body.newPassword ? hashPassword(body.newPassword) : undefined,
    });

    return Response.json({
      message: "Usuário atualizado com sucesso.",
      overview: getPlatformAdminOverview(),
    });
  } catch (err) {
    console.error("[PATCH /api/admin/users/[id]]", err);
    const msg = err instanceof Error ? err.message : "Erro ao atualizar usuário.";
    return Response.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const { id } = await context.params;
    if (id === guard.user.id) {
      return Response.json(
        { error: "Você não pode excluir a própria conta logada." },
        { status: 400 }
      );
    }

    adminDeleteUser(id);
    return Response.json({
      message: "Usuário excluído com sucesso.",
      overview: getPlatformAdminOverview(),
    });
  } catch (err) {
    console.error("[DELETE /api/admin/users/[id]]", err);
    const msg = err instanceof Error ? err.message : "Erro ao excluir usuário.";
    return Response.json({ error: msg }, { status: 400 });
  }
}
