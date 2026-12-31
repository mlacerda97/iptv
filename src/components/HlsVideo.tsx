"use client";

import React, { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { AlertCircle, Loader2 } from "lucide-react";

interface HlsVideoProps {
  src: string;
  autoPlay?: boolean;
  muted?: boolean;
  playing?: boolean;
  volume?: number;
  className?: string;
  /** "contain" mostra o quadro inteiro, sem cortar a imagem. */
  fit?: "cover" | "contain";
  videoRefExternal?: React.RefObject<HTMLVideoElement | null>;
  onStatusChange?: (status: "loading" | "playing" | "error") => void;
  onResolutionChange?: (res: string) => void;
}

type EngineMode = "hls-direct" | "hls-proxy" | "mpegts-proxy" | "native-direct" | "native-proxy";

function toProxyUrl(raw: string): string {
  if (raw.startsWith("/api/proxy")) return raw;
  return `/api/proxy?url=${encodeURIComponent(raw)}`;
}

function getInitialEngineOrder(src: string): EngineMode[] {
  const low = src.toLowerCase();
  const isAlreadyProxy = src.startsWith("/api/proxy");
  const isMixedContent =
    typeof window !== "undefined" &&
    window.location.protocol === "https:" &&
    src.startsWith("http://");

  const isExplicitVideoFile = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(low);
  const isExplicitHls = low.includes(".m3u8") || low.includes("m3u8");
  const isExplicitTs = /\.ts(\?|$)/i.test(low);

  if (isExplicitVideoFile) {
    return isAlreadyProxy || isMixedContent
      ? ["native-proxy"]
      : ["native-direct", "native-proxy"];
  }

  if (isExplicitTs) {
    return ["mpegts-proxy", "hls-proxy"];
  }

  if (isExplicitHls) {
    return isAlreadyProxy || isMixedContent
      ? ["hls-proxy", "mpegts-proxy"]
      : ["hls-direct", "hls-proxy", "mpegts-proxy"];
  }

  // URLs sem extensão (muito comuns em streams MPEG-TS ou redirects HLS):
  // tenta HLS via proxy e depois MPEG-TS via proxy automaticamente
  return ["hls-proxy", "mpegts-proxy", "native-proxy"];
}

export function HlsVideo({
  src,
  autoPlay = true,
  muted = false,
  playing = true,
  volume = 0.85,
  className = "",
  fit = "cover",
  videoRefExternal,
  onStatusChange,
  onResolutionChange,
}: HlsVideoProps) {
  const internalRef = useRef<HTMLVideoElement | null>(null);
  const videoRef = videoRefExternal ?? internalRef;
  const [status, setStatus] = useState<"loading" | "playing" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [attemptIndex, setAttemptIndex] = useState(0);

  useEffect(() => {
    setAttemptIndex(0);
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    const order = getInitialEngineOrder(src);
    const engine = order[attemptIndex];
    if (!engine) {
      setStatus("error");
      setErrorMessage(
        "Stream offline, bloqueado na origem (403/404) ou em codec não suportado pelo navegador."
      );
      onStatusChange?.("error");
      return;
    }

    let cancelled = false;
    let hls: Hls | null = null;
    let mpegtsPlayer: {
      destroy: () => void;
      unload: () => void;
      detachMediaElement: () => void;
      pause: () => void;
    } | null = null;

    setStatus("loading");
    setErrorMessage("");
    onStatusChange?.("loading");

    const advanceOrFail = () => {
      if (cancelled) return;
      if (attemptIndex + 1 < order.length) {
        setAttemptIndex((idx) => idx + 1);
      } else {
        setStatus("error");
        setErrorMessage(
          "Stream offline, recusado na origem (403/404) ou em formato incompatível com o navegador."
        );
        onStatusChange?.("error");
      }
    };

    const effectiveSrc =
      engine.endsWith("-proxy") && /^https?:\/\//i.test(src) ? toProxyUrl(src) : src;

    const startPlay = () => {
      if (!autoPlay || !playing) return;
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {});
      });
    };

    if (engine === "hls-direct" || engine === "hls-proxy") {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 30,
          manifestLoadingTimeOut: 10000,
          manifestLoadingMaxRetry: 1,
        });
        hls.loadSource(effectiveSrc);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          if (data.levels?.length) {
            const maxHeight = Math.max(...data.levels.map((l) => l.height || 0));
            if (maxHeight >= 2160) onResolutionChange?.("4K UHD");
            else if (maxHeight >= 1080) onResolutionChange?.("1080p FHD");
            else if (maxHeight >= 720) onResolutionChange?.("720p HD");
          }
          startPlay();
        });

        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            hls?.destroy();
            hls = null;
            advanceOrFail();
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = effectiveSrc;
        startPlay();
      } else {
        advanceOrFail();
      }
    } else if (engine === "mpegts-proxy") {
      import("mpegts.js")
        .then((mod) => {
          if (cancelled) return;
          const mpegts = mod.default;
          if (!mpegts?.isSupported()) {
            advanceOrFail();
            return;
          }

          const player = mpegts.createPlayer(
            {
              type: "mpegts",
              isLive: true,
              url: effectiveSrc,
            },
            {
              enableWorker: true,
              liveBufferLatencyChasing: true,
              autoCleanupSourceBuffer: true,
            }
          );

          mpegtsPlayer = player;
          player.attachMediaElement(video);
          player.load();
          startPlay();

          player.on(mpegts.Events.ERROR, () => {
            try {
              player.pause();
              player.unload();
              player.detachMediaElement();
              player.destroy();
            } catch {
              // ignore
            }
            mpegtsPlayer = null;
            advanceOrFail();
          });
        })
        .catch(() => {
          advanceOrFail();
        });
    } else {
      // native-direct | native-proxy (MP4 / WebM)
      video.src = effectiveSrc;
      startPlay();
    }

    const handlePlaying = () => {
      if (cancelled) return;
      setStatus("playing");
      onStatusChange?.("playing");
      if (video.videoHeight >= 2160) onResolutionChange?.("4K UHD");
      else if (video.videoHeight >= 1080) onResolutionChange?.("1080p FHD");
      else if (video.videoHeight >= 720) onResolutionChange?.("720p HD");
    };
    const handleWaiting = () => {
      if (!cancelled) {
        setStatus("loading");
        onStatusChange?.("loading");
      }
    };
    const handleError = () => {
      if (engine === "native-direct" || engine === "native-proxy") {
        advanceOrFail();
      }
    };

    video.addEventListener("playing", handlePlaying);
    video.addEventListener("waiting", handleWaiting);
    video.addEventListener("error", handleError);

    return () => {
      cancelled = true;
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", handleWaiting);
      video.removeEventListener("error", handleError);
      if (hls) {
        hls.destroy();
      }
      if (mpegtsPlayer) {
        try {
          mpegtsPlayer.pause();
          mpegtsPlayer.unload();
          mpegtsPlayer.detachMediaElement();
          mpegtsPlayer.destroy();
        } catch {
          // ignore
        }
      }
      video.removeAttribute("src");
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, attemptIndex]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
  }, [muted, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.max(0, Math.min(1, volume));
  }, [volume, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [playing, videoRef]);

  return (
    <div className={`relative h-full w-full overflow-hidden bg-black ${className}`}>
      <video
        ref={videoRef}
        playsInline
        muted={muted}
        className={`h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"}`}
      />

      {status === "loading" && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/50">
          <Loader2 className="h-11 w-11 animate-spin text-white" />
          <span className="sr-only">Carregando vídeo</span>
        </div>
      )}

      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface p-6 text-center">
          <AlertCircle className="h-9 w-9 text-lamp" />
          <p className="mt-3 text-lg font-bold text-white">
            Não deu para abrir este vídeo
          </p>
          <p className="mt-1 max-w-md text-sm leading-relaxed text-soft">
            {errorMessage}
          </p>
        </div>
      )}
    </div>
  );
}
