import { NextRequest } from "next/server";
import {
  generateSessionToken,
  getRequestUser,
  SESSION_TTL_MS,
} from "@/lib/auth";
import {
  confirmPairingRequest,
  getBootstrapData,
  revokeDeviceById,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const body = (await request.json()) as {
      code?: string;
      deviceName?: string;
    };
    const code = body.code?.trim();
    if (!code || code.length < 6) {
      return Response.json(
        { error: "Informe um código de pareamento de 6 dígitos." },
        { status: 400 }
      );
    }

    const forwarded = request.headers.get("x-forwarded-for");
    const ipMasked = forwarded?.split(",")[0]?.trim() || "192.168.0.x";

    const device = confirmPairingRequest({
      code,
      userId: user.id,
      deviceName: body.deviceName?.trim() || "Nova Android TV",
      sessionToken: generateSessionToken(),
      ipMasked,
      ttlMs: SESSION_TTL_MS,
    });

    return Response.json({ device, bootstrap: getBootstrapData(user.id) });
  } catch (err) {
    console.error("[POST /api/devices]", err);
    return Response.json(
      { error: "Erro ao parear dispositivo." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = getRequestUser(request);
    if (!user) return Response.json({ error: "Não autenticado." }, { status: 401 });

    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return Response.json(
        { error: "ID do dispositivo obrigatório." },
        { status: 400 }
      );
    }
    revokeDeviceById(user.id, id);
    return Response.json({ bootstrap: getBootstrapData(user.id) });
  } catch (err) {
    console.error("[DELETE /api/devices]", err);
    return Response.json(
      { error: "Erro ao desconectar dispositivo." },
      { status: 500 }
    );
  }
}
