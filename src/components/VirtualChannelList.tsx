"use client";

import React, { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { LiveChannel } from "@/types/iptv";
import { getArtwork } from "@/data/artwork";
import { Backdrop, ChannelBadge, ProgressBar } from "./MediaArtwork";

interface VirtualChannelListProps {
  channels: LiveChannel[];
  activeChannelId: string;
  favoriteChannelIds: string[];
  onSelectChannel: (channel: LiveChannel) => void;
  onOpenFullscreen: (channel: LiveChannel) => void;
  onToggleFavorite: (channelId: string) => void;
}

const ROW_HEIGHT = 100;
const OVERSCAN = 6;

/**
 * Lista virtualizada de alta performance para suportar 20.000+ canais sem travar o DOM.
 * Renderiza apenas as linhas visíveis na janela + overscan suave.
 */
export function VirtualChannelList({
  channels,
  activeChannelId,
  favoriteChannelIds,
  onSelectChannel,
  onOpenFullscreen,
  onToggleFavorite,
}: VirtualChannelListProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => setViewportHeight(el.clientHeight || 640);
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reseta scroll ao mudar drasticamente o filtro
  useEffect(() => {
    if (containerRef.current && scrollTop > channels.length * ROW_HEIGHT) {
      containerRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [channels.length, scrollTop]);

  const useVirtual = channels.length > 40;
  const totalHeight = channels.length * ROW_HEIGHT;

  const startIndex = useVirtual
    ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    : 0;
  const endIndex = useVirtual
    ? Math.min(
        channels.length,
        Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN
      )
    : channels.length;

  const visibleSlice = channels.slice(startIndex, endIndex);

  const renderRow = (ch: LiveChannel) => {
    const isSelected = activeChannelId === ch.id;
    const isFav = favoriteChannelIds.includes(ch.id);

    return (
      <div
        key={ch.id}
        className={`flex h-[96px] items-center rounded-xl transition-colors ${
          isSelected ? "bg-raised" : "hover:bg-surface"
        }`}
      >
        <button
          onClick={() => (isSelected ? onOpenFullscreen(ch) : onSelectChannel(ch))}
          aria-current={isSelected}
          className="flex min-w-0 flex-1 items-center gap-4 rounded-xl p-2.5 text-left"
        >
          <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-md xl:w-36">
            <Backdrop
              id={ch.id}
              accentFrom={ch.accentFrom}
              accentTo={ch.accentTo}
              width={360}
            />
            {!getArtwork(ch.id) && ch.logoUrl && (
              <span className="absolute inset-0 flex items-center justify-center p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ch.logoUrl}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="max-h-[68%] max-w-[78%] object-contain drop-shadow"
                />
              </span>
            )}
            <span className="absolute inset-0 bg-linear-to-t from-black/70 to-transparent to-50%" />
            <ProgressBar
              value={ch.currentProgram.progress}
              className="absolute inset-x-2 bottom-2"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-muted">
              {ch.number} {ch.name}
            </span>
            <span className="line-clamp-2 font-semibold leading-snug">
              {ch.currentProgram.title}
            </span>
            <span className="block truncate text-sm tabular-nums text-muted">
              {ch.nextPrograms[0]
                ? `${ch.nextPrograms[0].startTime} ${ch.nextPrograms[0].title}`
                : `até ${ch.currentProgram.endTime}`}
            </span>
          </span>
          <span className="max-xl:hidden">
            <ChannelBadge channel={ch} />
          </span>
        </button>
        <button
          onClick={() => onToggleFavorite(ch.id)}
          aria-label={`${ch.name} nos favoritos`}
          aria-pressed={isFav}
          className="mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:text-white"
        >
          <Star className={`h-5 w-5 ${isFav ? "fill-lamp text-lamp" : ""}`} />
        </button>
      </div>
    );
  };

  if (!useVirtual) {
    return (
      <ul aria-label="Canais" className="space-y-1">
        {channels.map((ch) => (
          <li key={ch.id}>{renderRow(ch)}</li>
        ))}
      </ul>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      aria-label="Canais"
      className="h-[72vh] min-h-[480px] overflow-y-auto pr-1"
    >
      <div className="relative w-full" style={{ height: `${totalHeight}px` }}>
        <div
          className="absolute inset-x-0 space-y-1"
          style={{ transform: `translateY(${startIndex * ROW_HEIGHT}px)` }}
        >
          {visibleSlice.map(renderRow)}
        </div>
      </div>
    </div>
  );
}
