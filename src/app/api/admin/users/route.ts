import { NextRequest } from "next/server";
import { hashPassword, requireAdmin } from "@/lib/auth";
import {
  createUser,
  findUserByEmail,
  getPlatformAdminOverview,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const guard = requireAdmin(request);
  if (guard.error) return guard.error;

  try {
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      password?: string;
      role?: "admin" | "user";
      maxDevices?: number;
      expiresDays?: number | null;
    };

    const email = body.email?.trim().toLowerCase() || "";
    const password = body.password || "";
    const name = body.name?.trim() || email.split("@")[0] || "Usuário";

    if (!email || !email.includes("@")) {
      return Response.json({ error: "Informe um e-mail válido." }, { status: 400 });
    }
    if (password.length < 6) {
      return Response.json(
        { error: "A senha deve ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }
    if (findUserByEmail(email)) {
      return Response.json(
        { error: "Já existe um usuário com este e-mail." },
        { status: 409 }
      );
    }

    const expiresAt =
      typeof body.expiresDays === "number" && body.expiresDays > 0
        ? Date.now() + body.expiresDays * 24 * 60 * 60 * 1000
        : null;

    const user = createUser({
      email,
      name,
      passwordHash: hashPassword(password),
      role: body.role === "admin" ? "admin" : "user",
      maxDevices:
        typeof body.maxDevices === "number" && body.maxDevices > 0
          ? body.maxDevices
          : 5,
      expiresAt,
    });

    return Response.json(
      {
        message: `Usuário ${user.email} criado com sucesso.`,
        overview: getPlatformAdminOverview(),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/admin/users]", err);
    return Response.json(
      { error: "Erro ao criar usuário." },
      { status: 500 }
    );
  }
}
