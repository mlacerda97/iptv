"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Settings2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ActivePlayback, LiveChannel } from "@/types/iptv";
import { HlsVideo } from "./HlsVideo";
import { ChannelBadge, LiveTag, ProgressBar } from "./MediaArtwork";

interface VideoPlayerModalProps {
  playback: ActivePlayback | null;
  channels: LiveChannel[];
  onClose: () => void;
  onSwitchChannel: (channel: LiveChannel) => void;
  onProgressSave?: (playback: ActivePlayback, positionSec: number, durationSec: number) => void;
}

export function VideoPlayerModal({
  playback,
  channels,
  onClose,
  onSwitchChannel,
  onProgressSave,
}: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showHud, setShowHud] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showZappingDrawer, setShowZappingDrawer] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState("Auto (Máxima)");
  const [detectedResolution, setDetectedResolution] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const triggerHud = useCallback(() => {
    setShowHud(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      setShowHud(false);
    }, 3800);
  }, []);

  const currentChannelIndex = playback?.channelId
    ? channels.findIndex((c) => c.id === playback.channelId)
    : -1;

  const zapChannel = useCallback(
    (delta: -1 | 1) => {
      if (channels.length === 0 || currentChannelIndex === -1) return;
      const nextIdx =
        (currentChannelIndex + delta + channels.length) % channels.length;
      onSwitchChannel(channels[nextIdx]);
      triggerHud();
    },
    [channels, currentChannelIndex, onSwitchChannel, triggerHud]
  );

  // Atalhos de teclado e Controle Remoto (Android TV D-Pad)
  useEffect(() => {
    if (!playback) return;
    triggerHud();

    const onKeyDown = (e: KeyboardEvent) => {
      triggerHud();
      if (e.key === "Escape") {
        if (showZappingDrawer) setShowZappingDrawer(false);
        else onClose();
      } else if (e.key === " " || e.key === "k") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "m" || e.key === "M") {
        setMuted((m) => !m);
      } else if (e.key === "c" || e.key === "C") {
        if (playback.type === "live") setShowZappingDrawer((d) => !d);
      } else if (e.key === "ArrowUp" && playback.type === "live" && !showZappingDrawer) {
        e.preventDefault();
        zapChannel(-1);
      } else if (e.key === "ArrowDown" && playback.type === "live" && !showZappingDrawer) {
        e.preventDefault();
        zapChannel(1);
      } else if (e.key === "f" || e.key === "F") {
        if (!document.fullscreenElement) {
          containerRef.current?.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [playback, onClose, showZappingDrawer, triggerHud, zapChannel]);

  const lastSavedAtRef = useRef(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playback) return;

    const onTime = () => {
      const cur = video.currentTime || 0;
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      setCurrentTime(cur);
      setDuration(dur);

      if (playback.type !== "live" && dur > 30 && cur > 5) {
        const now = Date.now();
        if (now - lastSavedAtRef.current > 12000) {
          lastSavedAtRef.current = now;
          onProgressSave?.(playback, cur, dur);
        }
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    video.addEventListener("timeupdate", onTime);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      if (playback.type !== "live" && video.duration > 30 && video.currentTime > 5) {
        onProgressSave?.(playback, video.currentTime, video.duration);
      }
      video.removeEventListener("timeupdate", onTime);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [playback, onProgressSave]);

  if (!playback) return null;

  const formatTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const togglePiP = async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (videoRef.current && document.pictureInPictureEnabled) {
        await videoRef.current.requestPictureInPicture();
      }
    } catch {
      // Navegador pode bloquear PiP sem gesto ou stream ativo
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (videoRef.current && duration > 0) {
      videoRef.current.currentTime = val;
      setCurrentTime(val);
    }
  };

  const hudVisible = showHud || showZappingDrawer || showQualityMenu || !playing;
  const isLive = playback.type === "live";
  const currentChannel = channels[currentChannelIndex];
  const iconButton =
    "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/20";
  const fade = (hidden: string) =>
    `transition-[opacity,transform,visibility] duration-300 ${
      hudVisible ? "visible opacity-100" : `invisible opacity-0 ${hidden}`
    }`;

  return (
    <div
      ref={containerRef}
      data-player
      role="dialog"
      aria-modal="true"
      aria-label={playback.title}
      onMouseMove={triggerHud}
      onClick={triggerHud}
      onFocus={triggerHud}
      className={`fixed inset-0 z-50 bg-black ${hudVisible ? "" : "cursor-none"}`}
    >
      <HlsVideo
        src={playback.streamUrl}
        playing={playing}
        muted={muted}
        volume={volume}
        videoRefExternal={videoRef}
        onResolutionChange={(res) => setDetectedResolution(res)}
        fit="contain"
      />

      <div
        className={`pointer-events-none absolute inset-0 bg-linear-to-b from-black/70 via-transparent via-30% to-black/90 ${fade("")}`}
      />

      {/* Topo: voltar, qualidade detectada e lista de canais */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between px-[var(--gutter)] pt-[max(1.25rem,env(safe-area-inset-top))] ${fade("-translate-y-3")}`}
      >
        <button onClick={onClose} aria-label="Voltar" className={`-ml-3 ${iconButton}`}>
          <ArrowLeft className="h-7 w-7" />
        </button>
        <div className="flex items-center gap-4">
          <span className="text-sm font-semibold text-white/85">
            {detectedResolution || playback.quality}
          </span>
          {isLive && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowZappingDrawer((d) => !d);
              }}
              aria-expanded={showZappingDrawer}
              title="Atalho: C"
              className={`inline-flex h-12 items-center gap-2.5 rounded-lg px-5 font-semibold transition-colors ${
                showZappingDrawer
                  ? "bg-white text-black hover:bg-white/80"
                  : "bg-white/20 text-white hover:bg-white/30"
              }`}
            >
              <ListVideo className="h-5 w-5" />
              Canais
            </button>
          )}
        </div>
      </div>

      {/* Lista de canais, sem interromper o vídeo */}
      {isLive && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-y-0 right-0 z-30 flex w-[min(24rem,88vw)] flex-col bg-canvas/95 transition-[transform,visibility] duration-400 ease-out-expo ${
            showZappingDrawer ? "visible translate-x-0" : "invisible translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between py-4 pl-6 pr-3">
            <h3 className="text-xl font-bold">Canais</h3>
            <button
              onClick={() => setShowZappingDrawer(false)}
              aria-label="Fechar lista de canais"
              className={iconButton}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-6">
            {channels.map((ch) => {
              const active = ch.id === playback.channelId;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSwitchChannel(ch)}
                  aria-current={active}
                  className={`flex w-full items-center gap-3.5 rounded-xl p-3 text-left -outline-offset-3 transition-colors ${
                    active ? "bg-white text-black" : "text-white hover:bg-raised"
                  }`}
                >
                  <ChannelBadge channel={ch} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {ch.number} {ch.name}
                    </span>
                    <span
                      className={`block truncate text-sm ${active ? "text-black/70" : "text-muted"}`}
                    >
                      {ch.currentProgram.title}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Base: título, linha do tempo e controles */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 z-20 px-[var(--gutter)] pb-[max(1.25rem,env(safe-area-inset-bottom))] ${fade("translate-y-4")}`}
      >
        <div className="mb-4 max-w-3xl">
          {isLive && <LiveTag className="mb-2" />}
          <h2 className="text-balance text-2xl font-bold tracking-[-0.01em] text-white sm:text-4xl">
            {playback.title}
          </h2>
          <p className="mt-1 text-base text-white/80 sm:text-lg">{playback.subtitle}</p>
        </div>

        {isLive
          ? currentChannel && (
              <div className="flex items-center gap-4 py-2 text-sm font-medium tabular-nums text-white/85">
                {currentChannel.currentProgram.startTime}
                <ProgressBar value={currentChannel.currentProgram.progress} className="flex-1" />
                {currentChannel.currentProgram.endTime}
              </div>
            )
          : duration > 0 && (
              <div className="flex items-center gap-4 text-sm font-medium tabular-nums text-white/85">
                {formatTime(currentTime)}
                <input
                  type="range"
                  aria-label="Posição do vídeo"
                  aria-valuetext={`${formatTime(currentTime)} de ${formatTime(duration)}`}
                  min={0}
                  max={duration}
                  value={currentTime}
                  onChange={handleSeek}
                  className="scrubber min-w-0 flex-1"
                  style={
                    { "--fill": `${(currentTime / duration) * 100}%` } as React.CSSProperties
                  }
                />
                {formatTime(duration)}
              </div>
            )}

        <div className="-mx-3 mt-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pausar" : "Reproduzir"}
              className={iconButton}
            >
              {playing ? (
                <Pause className="h-8 w-8 fill-white" />
              ) : (
                <Play className="h-8 w-8 fill-white" />
              )}
            </button>

            {isLive && (
              <>
                <button
                  onClick={() => zapChannel(-1)}
                  aria-label="Canal anterior"
                  title="Canal anterior (seta para cima)"
                  className={iconButton}
                >
                  <ChevronUp className="h-7 w-7" />
                </button>
                <button
                  onClick={() => zapChannel(1)}
                  aria-label="Próximo canal"
                  title="Próximo canal (seta para baixo)"
                  className={iconButton}
                >
                  <ChevronDown className="h-7 w-7" />
                </button>
              </>
            )}

            <button
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Ativar som" : "Silenciar"}
              className={iconButton}
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-6 w-6" />
              ) : (
                <Volume2 className="h-6 w-6" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                setMuted(false);
                setVolume(Number(e.target.value));
              }}
              className="scrubber hidden w-24 sm:block"
              style={{ "--fill": `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}
            />
          </div>

          <div className="relative flex items-center gap-1">
            <button
              onClick={() => setShowQualityMenu((q) => !q)}
              aria-expanded={showQualityMenu}
              aria-label={`Qualidade: ${selectedQuality}`}
              className="inline-flex h-12 items-center gap-2 rounded-full px-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Settings2 className="h-6 w-6" />
              <span className="max-sm:hidden">{selectedQuality}</span>
            </button>

            {showQualityMenu && (
              <div className="absolute bottom-14 right-0 w-56 rounded-xl bg-raised p-2 shadow-[0_16px_40px_rgb(0_0_0/0.6)]">
                {["Auto (Máxima)", "4K UHD", "1080p FHD", "720p HD", "Áudio Original"].map(
                  (opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setSelectedQuality(opt);
                        setShowQualityMenu(false);
                      }}
                      aria-pressed={selectedQuality === opt}
                      className="flex h-11 w-full items-center justify-between rounded-lg px-3 text-left text-[0.9375rem] font-medium text-white transition-colors hover:bg-line"
                    >
                      {opt}
                      {selectedQuality === opt && <Check className="h-5 w-5" />}
                    </button>
                  )
                )}
              </div>
            )}

            <button
              onClick={togglePiP}
              aria-label="Picture-in-picture"
              title="Picture-in-picture"
              className={`${iconButton} max-sm:hidden`}
            >
              <PictureInPicture2 className="h-6 w-6" />
            </button>
            <button
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
              title="Tela cheia (F)"
              className={iconButton}
            >
              {isFullscreen ? <Minimize className="h-6 w-6" /> : <Maximize className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
