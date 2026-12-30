import { NextRequest } from "next/server";
import {
  buildSessionCookieHeader,
  generatePairingCode,
  generateSessionToken,
  getRequestUser,
  SESSION_TTL_MS,
} from "@/lib/auth";
import {
  confirmPairingRequest,
  createPairingRequest,
  getBootstrapData,
  getPairingStatus,
  getSessionUser,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Polling da TV: verifica se o código de 6 dígitos já foi aprovado pelo usuário no celular/PC.
 * Quando aprovado, grava automaticamente o cookie de sessão na TV!
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")?.trim();
  const deviceToken = request.nextUrl.searchParams.get("deviceToken")?.trim();

  if (!code || !deviceToken) {
    return Response.json(
      { error: "Parâmetros code e deviceToken são obrigatórios." },
      { status: 400 }
    );
  }

  const state = getPairingStatus(code, deviceToken);
  if (state.status === "paired" && state.sessionToken) {
    const user = getSessionUser(state.sessionToken);
    if (user) {
      return Response.json(
        {
          status: "paired",
          authenticated: true,
          bootstrap: getBootstrapData(user.id),
        },
        {
          status: 200,
          headers: {
            "Set-Cookie": buildSessionCookieHeader(state.sessionToken),
          },
        }
      );
    }
  }

  return Response.json({
    status: state.status,
    expiresAt: "expiresAt" in state ? state.expiresAt : null,
  });
}

/**
 * POST /api/auth/pair
 * - action: "init"    -> TV gera um código real de 6 dígitos
 * - action: "confirm" -> Usuário autenticado aprova o código no celular/PC
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: "init" | "confirm";
      code?: string;
      deviceName?: string;
      platform?: "android_tv" | "android_mobile" | "web";
    };

    if (body.action === "init") {
      const code = generatePairingCode();
      const deviceToken = generateSessionToken();
      const req = createPairingRequest({
        code,
        deviceToken,
        deviceName: body.deviceName?.trim() || "Chromecast / Android TV",
        platform: body.platform || "android_tv",
      });
      return Response.json(req, { status: 201 });
    }

    if (body.action === "confirm") {
      const user = getRequestUser(request);
      if (!user) {
        return Response.json(
          { error: "Faça login primeiro para autorizar uma TV." },
          { status: 401 }
        );
      }

      const code = body.code?.trim();
      if (!code || code.length < 6) {
        return Response.json(
          { error: "Informe o código de 6 dígitos exibido na TV." },
          { status: 400 }
        );
      }

      const forwarded = request.headers.get("x-forwarded-for");
      const ipMasked = forwarded?.split(",")[0]?.trim() || "192.168.0.x";
      const sessionToken = generateSessionToken();

      const device = confirmPairingRequest({
        code,
        userId: user.id,
        deviceName: body.deviceName?.trim() || "Chromecast / Android TV",
        sessionToken,
        ipMasked,
        ttlMs: SESSION_TTL_MS,
      });

      return Response.json({
        ok: true,
        device,
        bootstrap: getBootstrapData(user.id),
      });
    }

    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/auth/pair]", err);
    return Response.json(
      { error: "Erro no pareamento de TV." },
      { status: 500 }
    );
  }
}
