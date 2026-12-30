import { NextRequest } from "next/server";
import {
  addPairedDevice,
  getBootstrapData,
  revokeDeviceById,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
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
    const device = addPairedDevice(
      code,
      body.deviceName?.trim() || "Nova Android TV",
      ipMasked
    );

    return Response.json({ device, bootstrap: getBootstrapData() });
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
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return Response.json(
        { error: "ID do dispositivo obrigatório." },
        { status: 400 }
      );
    }
    revokeDeviceById(id);
    return Response.json({ bootstrap: getBootstrapData() });
  } catch (err) {
    console.error("[DELETE /api/devices]", err);
    return Response.json(
      { error: "Erro ao desconectar dispositivo." },
      { status: 500 }
    );
  }
}
