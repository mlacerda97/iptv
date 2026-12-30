"use client";

import React, { useMemo, useState } from "react";
import { Maximize2, Search, Star, Volume2, VolumeX } from "lucide-react";
import { LiveChannel } from "@/types/iptv";
import { Backdrop, ChannelBadge, LiveTag, ProgressBar } from "./MediaArtwork";
import { chipClass } from "./CatalogView";
import { primaryButton, secondaryButton } from "./HomeView";
import { HlsVideo } from "./HlsVideo";

interface LiveTvViewProps {
  channels: LiveChannel[];
  favoriteChannelIds: string[];
  onToggleFavorite: (channelId: string) => void;
  onOpenFullscreenPlayer: (channel: LiveChannel) => void;
  /** Pausa a prévia enquanto o player em tela cheia está aberto. */
  covered: boolean;
}

export function LiveTvView({
  channels,
  favoriteChannelIds,
  onToggleFavorite,
  onOpenFullscreenPlayer,
  covered,
}: LiveTvViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");
  const [filterQuery, setFilterQuery] = useState("");
  const [selectedChannelId, setSelectedChannelId] = useState<string>(channels[0]?.id ?? "");
  const [previewMuted, setPreviewMuted] = useState(true);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(channels.map((c) => c.category)));
    return ["Todos", "Favoritos", ...unique];
  }, [channels]);

  const filteredChannels = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      const matchesCategory =
        selectedCategory === "Todos"
          ? true
          : selectedCategory === "Favoritos"
            ? favoriteChannelIds.includes(ch.id)
            : ch.category === selectedCategory;
      const matchesQuery =
        !q ||
        ch.name.toLowerCase().includes(q) ||
        ch.number.includes(q) ||
        ch.currentProgram.title.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [channels, selectedCategory, favoriteChannelIds, filterQuery]);

  const activeChannel =
    filteredChannels.find((c) => c.id === selectedChannelId) ?? filteredChannels[0] ?? channels[0];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">TV ao vivo</h1>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            aria-label="Filtrar canal ou programa"
            placeholder="Filtrar canal ou programa"
            className="h-11 w-full rounded-full bg-raised pl-11 pr-4 text-base text-white caret-lamp placeholder:text-muted"
          />
        </div>
      </div>

      <div className="no-scrollbar -mx-[var(--gutter)] mt-4 flex gap-2 overflow-x-auto px-[var(--gutter)] py-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            aria-pressed={selectedCategory === cat}
            className={chipClass(selectedCategory === cat)}
          >
            {cat === "Favoritos" && <Star className="h-4 w-4 fill-current" />}
            {cat}
          </button>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,6fr)] lg:gap-10">
        {/* Prévia do canal selecionado */}
        {activeChannel && (
          <div className="self-start lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-black max-sm:-mx-[var(--gutter)] max-sm:rounded-none">
              <HlsVideo
                src={activeChannel.streamUrl}
                muted={previewMuted}
                autoPlay
                playing={!covered}
              />
              <button
                onClick={() => setPreviewMuted((m) => !m)}
                aria-label={previewMuted ? "Ativar som da prévia" : "Silenciar prévia"}
                className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
              >
                {previewMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
            </div>

            <div className="mt-5">
              <p className="flex items-center gap-2.5 text-[0.9375rem] font-medium text-soft">
                <LiveTag />
                {activeChannel.number} {activeChannel.name}
                <span className="text-muted">{activeChannel.quality}</span>
              </p>
              <h2 className="mt-2 text-balance text-2xl font-bold tracking-[-0.01em] sm:text-3xl">
                {activeChannel.currentProgram.title}
              </h2>
              <div className="mt-3 flex items-center gap-3 text-sm tabular-nums text-muted">
                {activeChannel.currentProgram.startTime}
                <ProgressBar
                  value={activeChannel.currentProgram.progress}
                  className="max-w-64 flex-1"
                />
                {activeChannel.currentProgram.endTime}
              </div>
              <p className="mt-3 max-w-[65ch] leading-relaxed text-soft">
                {activeChannel.currentProgram.description}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  onClick={() => onOpenFullscreenPlayer(activeChannel)}
                  className={primaryButton}
                >
                  <Maximize2 className="h-5 w-5" />
                  Tela cheia
                </button>
                <button
                  onClick={() => onToggleFavorite(activeChannel.id)}
                  aria-pressed={favoriteChannelIds.includes(activeChannel.id)}
                  className={secondaryButton}
                >
                  <Star
                    className={`h-5 w-5 ${
                      favoriteChannelIds.includes(activeChannel.id) ? "fill-lamp text-lamp" : ""
                    }`}
                  />
                  Favorito
                </button>
              </div>

              {activeChannel.nextPrograms.length > 0 && (
                <>
                  <h3 className="mt-8 font-bold">A seguir</h3>
                  <ul className="mt-2 divide-y divide-line">
                    {activeChannel.nextPrograms.map((prog) => (
                      <li key={prog.id} className="flex gap-5 py-3">
                        <span className="w-12 shrink-0 font-semibold tabular-nums text-soft">
                          {prog.startTime}
                        </span>
                        <span>
                          <span className="block font-semibold">{prog.title}</span>
                          <span className="mt-0.5 block text-sm text-muted">
                            {prog.description}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}

        {/* Guia de canais */}
        <div>
          {filteredChannels.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-lg font-semibold">Nenhum canal encontrado</p>
              <button
                onClick={() => {
                  setSelectedCategory("Todos");
                  setFilterQuery("");
                }}
                className={`mt-4 ${secondaryButton}`}
              >
                Ver todos os canais
              </button>
            </div>
          ) : (
            <ul aria-label="Canais" className="space-y-1">
              {filteredChannels.map((ch) => {
                const isSelected = activeChannel?.id === ch.id;
                const isFav = favoriteChannelIds.includes(ch.id);
                return (
                  <li
                    key={ch.id}
                    className={`flex items-center rounded-xl transition-colors ${
                      isSelected ? "bg-raised" : "hover:bg-surface"
                    }`}
                  >
                    <button
                      onClick={() =>
                        isSelected ? onOpenFullscreenPlayer(ch) : setSelectedChannelId(ch.id)
                      }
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
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
