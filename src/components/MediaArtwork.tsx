"use client";

import React, { useEffect, useRef, useState } from "react";
import { Play, Star } from "lucide-react";
import { LiveChannel, VodItem } from "@/types/iptv";
import { getArtwork, sizedSrc } from "@/data/artwork";
import { getTitleStyle } from "@/lib/fonts";

/** Foto de fundo; enquanto carrega (ou se falhar) ficam as cores do próprio título. */
export function Backdrop({
  id,
  imageUrl,
  accentFrom,
  accentTo,
  width = 640,
  focus,
  eager = false,
  className = "",
}: {
  id: string;
  imageUrl?: string;
  accentFrom: string;
  accentTo: string;
  width?: number;
  focus?: string;
  eager?: boolean;
  className?: string;
}) {
  const art = getArtwork(id);
  const resolvedSrc = imageUrl || (art ? sizedSrc(art.src, width) : undefined);
  const resolvedFocus = focus ?? art?.focus ?? "50% 35%";
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    setState("loading");
    const img = imgRef.current;
    if (img?.complete) setState(img.naturalWidth > 0 ? "ready" : "error");
  }, [resolvedSrc]);

  return (
    <div
      className={`absolute inset-0 overflow-hidden ${className}`}
      style={{ background: `linear-gradient(160deg, ${accentTo}, ${accentFrom} 70%)` }}
    >
      {resolvedSrc && state !== "error" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
          className={`h-full w-full object-cover transition-opacity duration-500 ${
            state === "ready" ? "opacity-100" : "opacity-0"
          }`}
          style={{ objectPosition: resolvedFocus }}
        />
      )}
    </div>
  );
}

/** Letreiro do título. O que vem depois de ":" vira subtítulo menor. */
export function TitleArt({
  id,
  title,
  className = "",
  style,
}: {
  id: string;
  title: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [main, sub] = title.split(": ");
  return (
    <span
      className={`block text-balance ${getTitleStyle(id).className} ${className}`}
      style={style}
    >
      {main}
      {sub && (
        <>
          <span className="sr-only">: </span>
          <span className="mt-[0.35em] block text-[0.42em] leading-tight">{sub}</span>
        </>
      )}
    </span>
  );
}

export function ProgressBar({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`block h-1 overflow-hidden rounded-full bg-white/25 ${className}`}>
      <span className="block h-full rounded-full bg-lamp" style={{ width: `${value}%` }} />
    </span>
  );
}

export function LiveTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-[4px] bg-live px-1.5 py-0.5 text-xs font-bold text-white ${className}`}
    >
      AO VIVO
    </span>
  );
}

export function PosterCard({
  item,
  onSelect,
  className = "",
}: {
  item: VodItem;
  onSelect: (item: VodItem) => void;
  className?: string;
}) {
  return (
    <button onClick={() => onSelect(item)} className={`card block text-left ${className}`}>
      <span className="card-art relative block aspect-[2/3] w-full overflow-hidden rounded-lg [container-type:inline-size]">
        <Backdrop
          id={item.id}
          imageUrl={item.posterUrl}
          accentFrom={item.accentFrom}
          accentTo={item.accentTo}
          width={560}
        />
        <span className="absolute inset-0 bg-linear-to-t from-black/90 via-black/25 via-45% to-transparent" />
        <span className="absolute inset-x-[6%] bottom-[6%] text-center text-white">
          <TitleArt
            id={item.id}
            title={item.title}
            style={{ fontSize: `${getTitleStyle(item.id).size}cqw` }}
          />
        </span>
      </span>
    </button>
  );
}

export function ContinueCard({
  item,
  onPlay,
}: {
  item: VodItem;
  onPlay: (item: VodItem) => void;
}) {
  return (
    <button
      onClick={() => onPlay(item)}
      aria-label={`Continuar ${item.title}. ${item.continueWatchingLabel ?? ""}`}
      className="card group w-[16rem] text-left sm:w-[20rem]"
    >
      <span className="card-art relative block aspect-video overflow-hidden rounded-lg">
        <Backdrop
          id={item.id}
          imageUrl={item.posterUrl}
          accentFrom={item.accentFrom}
          accentTo={item.accentTo}
        />
        <span className="absolute inset-0 bg-linear-to-t from-black/80 to-transparent to-55%" />
        <span className="absolute inset-x-3 bottom-3 flex items-center gap-3">
          <Play className="h-5 w-5 shrink-0 fill-white text-white" />
          <ProgressBar value={item.continueWatchingProgress ?? 0} className="flex-1" />
        </span>
      </span>
      <span className="mt-3 block truncate text-[0.9375rem] font-semibold">{item.title}</span>
      <span className="block truncate text-sm text-muted">{item.continueWatchingLabel}</span>
    </button>
  );
}

export function ChannelCard({
  channel,
  onPlay,
  className = "w-[16rem] sm:w-[20rem]",
}: {
  channel: LiveChannel;
  onPlay: (channel: LiveChannel) => void;
  className?: string;
}) {
  const program = channel.currentProgram;
  const hasCuratedArt = Boolean(getArtwork(channel.id));
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <button
      onClick={() => onPlay(channel)}
      aria-label={`Assistir ${channel.name}: ${program.title}`}
      className={`card text-left ${className}`}
    >
      <span className="card-art relative block aspect-video overflow-hidden rounded-lg">
        <Backdrop
          id={channel.id}
          accentFrom={channel.accentFrom}
          accentTo={channel.accentTo}
        />
        {!hasCuratedArt && channel.logoUrl && !logoFailed && (
          <span className="absolute inset-0 flex items-center justify-center p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={channel.logoUrl}
              alt=""
              loading="lazy"
              onError={() => setLogoFailed(true)}
              className="max-h-[56%] max-w-[68%] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            />
          </span>
        )}
        <span className="absolute inset-0 bg-linear-to-t from-black/80 to-transparent to-55%" />
        <LiveTag className="absolute left-3 top-3" />
        <ProgressBar value={program.progress} className="absolute inset-x-3 bottom-3" />
      </span>
      <span className="mt-3 flex items-center gap-3">
        <ChannelBadge channel={channel} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-semibold">{program.title}</span>
          <span className="block truncate text-sm text-muted">
            {channel.name} · {program.endTime === "24h" ? channel.category : `até ${program.endTime}`}
          </span>
        </span>
      </span>
    </button>
  );
}

export function ChannelBadge({ channel }: { channel: LiveChannel }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    setState("loading");
  }, [channel.logoUrl]);

  const showImg = Boolean(channel.logoUrl) && state !== "error";

  return (
    <span
      className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md text-xs font-extrabold text-white"
      style={{
        background: state === "ready" ? "#000" : channel.accentFrom,
      }}
    >
      {state !== "ready" && <span>{channel.shortCode}</span>}
      {showImg && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={channel.logoUrl}
          alt=""
          loading="lazy"
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
          className={`absolute inset-0 h-full w-full object-contain p-1 transition-opacity duration-300 ${
            state === "ready" ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </span>
  );
}

/** Ano, classificação, duração e qualidade em uma linha. */
export function MetaLine({ item, className = "" }: { item: VodItem; className?: string }) {
  return (
    <span
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.9375rem] font-medium text-soft ${className}`}
    >
      <span className="inline-flex items-center gap-1.5 font-semibold text-lamp">
        <Star className="h-4 w-4 fill-current" />
        <span className="sr-only">Nota </span>
        {item.score}
      </span>
      <span>{item.year}</span>
      <span className="rounded-[4px] border border-white/45 px-1.5 text-sm leading-5">
        {item.rating}
      </span>
      <span>{item.duration}</span>
      <span>{item.qualityBadges[0]}</span>
    </span>
  );
}
