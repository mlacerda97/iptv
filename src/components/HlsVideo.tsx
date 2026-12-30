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

function toProxyUrl(raw: string): string {
  if (raw.startsWith("/api/proxy")) return raw;
  return `/api/proxy?url=${encodeURIComponent(raw)}`;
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
  const [usingProxy, setUsingProxy] = useState(false);

  // Reseta modo proxy ao trocar de stream
  useEffect(() => {
    const isMixedContent =
      typeof window !== "undefined" &&
      window.location.protocol === "https:" &&
      src.startsWith("http://");
    setUsingProxy(isMixedContent);
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    const effectiveSrc =
      usingProxy && /^https?:\/\//i.test(src) ? toProxyUrl(src) : src;

    let hls: Hls | null = null;
    setStatus("loading");
    setErrorMessage("");
    onStatusChange?.("loading");

    const isHls =
      src.toLowerCase().includes(".m3u8") ||
      src.toLowerCase().includes("m3u8") ||
      src.toLowerCase().includes("/live/");

    const triggerProxyOrError = (reason: string) => {
      if (!usingProxy && /^https?:\/\//i.test(src)) {
        // Fallback automático para o Proxy HLS server-side (contorna bloqueio CORS!)
        setUsingProxy(true);
        return;
      }
      setStatus("error");
      setErrorMessage(reason);
      onStatusChange?.("error");
    };

    if (isHls && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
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
        if (autoPlay && playing) {
          video.play().catch(() => {
            video.muted = true;
            video.play().catch(() => {});
          });
        }
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          hls?.destroy();
          triggerProxyOrError(
            "O servidor de mídia recusou a conexão ou o formato não é compatível com o navegador (no APK Android via ExoPlayer roda direto)."
          );
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl") || !isHls) {
      video.src = effectiveSrc;
      if (autoPlay && playing) {
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => {});
        });
      }
    } else {
      setStatus("error");
      setErrorMessage("Formato de stream não suportado neste navegador.");
      onStatusChange?.("error");
    }

    const handlePlaying = () => {
      setStatus("playing");
      onStatusChange?.("playing");
    };
    const handleWaiting = () => {
      setStatus("loading");
      onStatusChange?.("loading");
    };
    const handleError = () => {
      triggerProxyOrError("Não foi possível carregar este vídeo agora.");
    };

    video.addEventListener("playing", handlePlaying);
    video.addEventListener("waiting", handleWaiting);
    video.addEventListener("error", handleError);

    return () => {
      video.removeEventListener("playing", handlePlaying);
      video.removeEventListener("waiting", handleWaiting);
      video.removeEventListener("error", handleError);
      hls?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, usingProxy]);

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
          <span className="sr-only">
            {usingProxy ? "Conectando via Proxy HLS" : "Carregando vídeo"}
          </span>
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
