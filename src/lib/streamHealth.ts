export interface HealthTarget {
  id: string;
  streamUrl: string;
  kind: "live" | "vod";
}

function unwrapProxyTarget(raw: string): { url: string; referer?: string } {
  if (raw.startsWith("/api/proxy?")) {
    try {
      const sp = new URLSearchParams(raw.slice("/api/proxy?".length));
      const u = sp.get("url");
      const ref = sp.get("referer") || undefined;
      if (u) return { url: u, referer: ref };
    } catch {
      // ignore
    }
  }
  return { url: raw };
}

async function isStreamOnline(
  streamUrl: string,
  kind: "live" | "vod"
): Promise<boolean> {
  const { url, referer } = unwrapProxyTarget(streamUrl);
  if (!/^https?:\/\//i.test(url)) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const headers: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "*/*",
    };
    if (kind === "vod") {
      headers.Range = "bytes=0-511";
    }
    if (referer) {
      headers.Referer = referer;
      try {
        headers.Origin = new URL(referer).origin;
      } catch {
        // ignore
      }
    }

    const res = await fetch(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: controller.signal,
    });

    if (!res.ok && res.status !== 206) {
      res.body?.cancel().catch(() => {});
      return false;
    }

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const finalUrl = (res.url || url).toLowerCase();

    // Página HTML de erro/bloqueio nunca é stream de vídeo
    if (ct.includes("text/html")) {
      res.body?.cancel().catch(() => {});
      return false;
    }

    const looksLikeHls =
      ct.includes("mpegurl") ||
      ct.includes("vnd.apple") ||
      finalUrl.includes(".m3u8") ||
      finalUrl.includes(".m3u");

    if (looksLikeHls) {
      const reader = res.body?.getReader();
      if (!reader) return false;
      const chunk = await reader.read();
      reader.cancel().catch(() => {});
      if (!chunk.value || chunk.value.length === 0) return false;
      const head = Buffer.from(chunk.value).toString(
        "utf8",
        0,
        Math.min(256, chunk.value.length)
      );
      return head.trimStart().startsWith("#EXTM3U");
    }

    if (kind === "vod") {
      res.body?.cancel().catch(() => {});
      return (
        ct.includes("video/") ||
        ct.includes("application/octet-stream") ||
        /\.(mp4|mkv|avi|mov|webm)(\?|$)/i.test(finalUrl)
      );
    }

    // Para TV ao vivo no browser, aceita MP4/WebM e MPEG-TS (video/mp2t ou byte de sincronização 0x47)
    if (
      ct.includes("video/mp4") ||
      ct.includes("video/webm") ||
      ct.includes("video/mp2t")
    ) {
      res.body?.cancel().catch(() => {});
      return true;
    }

    // Verifica assinatura de MPEG-TS (byte 0x47) ou manifesto #EXTM3U em streams sem extensão/Content-Type genérico
    const reader = res.body?.getReader();
    if (!reader) return false;
    const chunk = await reader.read();
    reader.cancel().catch(() => {});
    if (!chunk.value || chunk.value.length === 0) return false;

    if (chunk.value[0] === 0x47) return true;
    const head = Buffer.from(chunk.value).toString(
      "utf8",
      0,
      Math.min(128, chunk.value.length)
    );
    return head.trimStart().startsWith("#EXTM3U");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkChannelsInBatches(
  targets: Array<{ id: string; streamUrl: string; kind?: "live" | "vod" }>,
  concurrency = 40
): Promise<{ onlineIds: string[]; offlineIds: string[] }> {
  const onlineIds: string[] = [];
  const offlineIds: string[] = [];

  for (let i = 0; i < targets.length; i += concurrency) {
    const batch = targets.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (item) => ({
        id: item.id,
        ok: await isStreamOnline(item.streamUrl, item.kind ?? "live"),
      }))
    );
    for (const r of results) {
      if (r.ok) onlineIds.push(r.id);
      else offlineIds.push(r.id);
    }
  }

  return { onlineIds, offlineIds };
}
