import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BLOCKED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
  "169.254.169.254",
  "metadata.google.internal",
]);

function isSafeTargetUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (BLOCKED_HOSTS.has(host) || host.startsWith("127.") || host.startsWith("169.254.")) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function buildProxyUrl(targetUrl: string, referer?: string): string {
  const base = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;
  return referer ? `${base}&referer=${encodeURIComponent(referer)}` : base;
}

function resolveAndProxy(ref: string, baseUrl: string, referer?: string): string {
  try {
    const abs = new URL(ref, baseUrl).toString();
    return buildProxyUrl(abs, referer);
  } catch {
    return ref;
  }
}

function rewriteM3u8Manifest(
  manifest: string,
  finalBaseUrl: string,
  referer?: string
): string {
  const lines = manifest.replace(/\r\n/g, "\n").split("\n");
  return lines
    .map((rawLine) => {
      const line = rawLine.trim();
      if (!line) return rawLine;

      if (line.startsWith("#")) {
        // Reescreve URI="..." em #EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP, etc.
        return rawLine.replace(/URI="([^"]+)"/gi, (_, uriValue: string) => {
          return `URI="${resolveAndProxy(uriValue, finalBaseUrl, referer)}"`;
        });
      }

      // Linha de URL de segmento (.ts/.m4s) ou sub-manifesto (.m3u8)
      return resolveAndProxy(line, finalBaseUrl, referer);
    })
    .join("\n");
}

function corsHeaders(extra?: Record<string, string>) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range, Content-Type, Accept",
    "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    ...extra,
  };
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url");
  if (!rawUrl) {
    return Response.json(
      { error: "Parâmetro 'url' é obrigatório." },
      { status: 400, headers: corsHeaders() }
    );
  }

  const target = isSafeTargetUrl(rawUrl);
  if (!target) {
    return Response.json(
      { error: "URL de destino inválida ou bloqueada por segurança." },
      { status: 400, headers: corsHeaders() }
    );
  }

  const rawReferer = request.nextUrl.searchParams.get("referer")?.trim() || undefined;
  const safeReferer = rawReferer && isSafeTargetUrl(rawReferer) ? rawReferer : undefined;

  const upstreamHeaders: Record<string, string> = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) LuminaTV/1.0 Chrome/131.0.0.0 Safari/537.36",
    Accept: "*/*",
  };

  if (safeReferer) {
    upstreamHeaders.Referer = safeReferer;
    try {
      upstreamHeaders.Origin = new URL(safeReferer).origin;
    } catch {
      // ignore
    }
  }

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    upstreamHeaders.Range = rangeHeader;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      headers: upstreamHeaders,
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!upstream.ok && upstream.status !== 206) {
      return Response.json(
        { error: `Servidor de mídia retornou HTTP ${upstream.status}` },
        { status: upstream.status, headers: corsHeaders() }
      );
    }

    const finalUrl = upstream.url || target.toString();
    const contentType = upstream.headers.get("content-type") || "";
    const looksLikeM3u8 =
      contentType.toLowerCase().includes("mpegurl") ||
      contentType.toLowerCase().includes("vnd.apple") ||
      finalUrl.toLowerCase().includes(".m3u8") ||
      finalUrl.toLowerCase().includes(".m3u");

    if (looksLikeM3u8) {
      const text = await upstream.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = rewriteM3u8Manifest(text, finalUrl, safeReferer);
        return new Response(rewritten, {
          status: 200,
          headers: corsHeaders({
            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
            "Cache-Control": "no-store",
          }),
        });
      }
      return new Response(text, {
        status: 200,
        headers: corsHeaders({
          "Content-Type": contentType || "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        }),
      });
    }

    const outHeaders: Record<string, string> = {
      "Content-Type": contentType || "application/octet-stream",
      "Cache-Control": "no-cache",
    };

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) outHeaders["Content-Length"] = contentLength;
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) outHeaders["Content-Range"] = contentRange;
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) outHeaders["Accept-Ranges"] = acceptRanges;

    return new Response(upstream.body, {
      status: upstream.status,
      headers: corsHeaders(outHeaders),
    });
  } catch (err) {
    clearTimeout(timeout);
    const msg =
      err instanceof Error && err.name === "AbortError"
        ? "Tempo esgotado ao conectar no servidor de stream."
        : "Falha ao conectar no servidor de stream.";
    return Response.json({ error: msg }, { status: 502, headers: corsHeaders() });
  }
}
