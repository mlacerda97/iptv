import {
  deleteOfflineChannelsByIds,
  listGlobalChannelsForHealthCheck,
  listGlobalVodForHealthCheck,
} from "@/lib/db";

export interface HealthTarget {
  id: string;
  streamUrl: string;
  kind: "live" | "vod";
}

export interface HealthJobStatus {
  running: boolean;
  cancelled: boolean;
  scope: "live" | "all";
  total: number;
  processed: number;
  online: number;
  removed: number;
  startedAt: number | null;
  finishedAt: number | null;
  message: string;
}

declare global {
  var __luminaHealthJob: HealthJobStatus | undefined;
  var __luminaHealthCancelRequested: boolean | undefined;
}

function defaultJobStatus(): HealthJobStatus {
  return {
    running: false,
    cancelled: false,
    scope: "live",
    total: 0,
    processed: 0,
    online: 0,
    removed: 0,
    startedAt: null,
    finishedAt: null,
    message: "",
  };
}

export function getHealthJobStatus(): HealthJobStatus {
  if (!globalThis.__luminaHealthJob) {
    globalThis.__luminaHealthJob = defaultJobStatus();
  }
  return globalThis.__luminaHealthJob;
}

export function requestStopHealthJob(): HealthJobStatus {
  globalThis.__luminaHealthCancelRequested = true;
  const job = getHealthJobStatus();
  if (job.running) {
    job.cancelled = true;
    job.message = "Cancelando verificação após o lote atual...";
  }
  return job;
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
  const timer = setTimeout(() => controller.abort(), 3200);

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

    if (
      ct.includes("video/mp4") ||
      ct.includes("video/webm") ||
      ct.includes("video/mp2t")
    ) {
      res.body?.cancel().catch(() => {});
      return true;
    }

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

export function startBackgroundHealthCheck(params: {
  playlistId?: string;
  includeVod: boolean;
}): HealthJobStatus {
  const existing = getHealthJobStatus();
  if (existing.running) return existing;

  const chTargets: HealthTarget[] = listGlobalChannelsForHealthCheck(
    params.playlistId
  ).map((c) => ({
    id: c.id,
    streamUrl: c.streamUrl,
    kind: "live",
  }));

  const vodTargets: HealthTarget[] = params.includeVod
    ? listGlobalVodForHealthCheck(params.playlistId).map((v) => ({
        id: v.id,
        streamUrl: v.streamUrl,
        kind: "vod",
      }))
    : [];

  const allTargets = [...chTargets, ...vodTargets];
  globalThis.__luminaHealthCancelRequested = false;

  const job: HealthJobStatus = {
    running: allTargets.length > 0,
    cancelled: false,
    scope: params.includeVod ? "all" : "live",
    total: allTargets.length,
    processed: 0,
    online: 0,
    removed: 0,
    startedAt: Date.now(),
    finishedAt: allTargets.length === 0 ? Date.now() : null,
    message:
      allTargets.length === 0
        ? "Nenhum item global para verificar."
        : `Verificando ${allTargets.length.toLocaleString("pt-BR")} itens em lotes de 60...`,
  };
  globalThis.__luminaHealthJob = job;

  if (allTargets.length === 0) return job;

  const BATCH_SIZE = 60;

  void (async () => {
    try {
      for (let i = 0; i < allTargets.length; i += BATCH_SIZE) {
        if (globalThis.__luminaHealthCancelRequested) {
          job.cancelled = true;
          break;
        }

        const batch = allTargets.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (item) => ({
            id: item.id,
            kind: item.kind,
            ok: await isStreamOnline(item.streamUrl, item.kind),
          }))
        );

        const deadChannels: string[] = [];
        const deadVod: string[] = [];

        for (const r of results) {
          job.processed++;
          if (r.ok) {
            job.online++;
          } else {
            job.removed++;
            if (r.kind === "live") deadChannels.push(r.id);
            else deadVod.push(r.id);
          }
        }

        // Remove imediatamente os mortos deste lote no SQLite (progresso salvo em tempo real!)
        if (deadChannels.length > 0 || deadVod.length > 0) {
          deleteOfflineChannelsByIds(deadChannels, deadVod);
        }

        job.message = `Testados ${job.processed.toLocaleString(
          "pt-BR"
        )} de ${job.total.toLocaleString("pt-BR")} · ${job.online.toLocaleString(
          "pt-BR"
        )} online · ${job.removed.toLocaleString("pt-BR")} removidos`;
      }
    } finally {
      job.running = false;
      job.finishedAt = Date.now();
      job.message = job.cancelled
        ? `Verificação interrompida: ${job.online.toLocaleString(
            "pt-BR"
          )} online mantidos e ${job.removed.toLocaleString("pt-BR")} removidos.`
        : `Limpeza concluída! ${job.online.toLocaleString(
            "pt-BR"
          )} itens online mantidos e ${job.removed.toLocaleString(
            "pt-BR"
          )} offline removidos.`;
    }
  })();

  return job;
}
