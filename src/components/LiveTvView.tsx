"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Maximize2, Search, Star, Volume2, VolumeX } from "lucide-react";
import { LiveChannel } from "@/types/iptv";
import { LiveTag, ProgressBar } from "./MediaArtwork";
import { chipClass } from "./CatalogView";
import { primaryButton, secondaryButton } from "./HomeView";
import { HlsVideo } from "./HlsVideo";
import { VirtualChannelList } from "./VirtualChannelList";

interface LiveTvViewProps {
  channels: LiveChannel[];
  totalChannelsInDb: number;
  categorySummary: Array<{ name: string; count: number }>;
  hiddenCategories: string[];
  favoriteChannelIds: string[];
  onToggleFavorite: (channelId: string) => void;
  onOpenFullscreenPlayer: (channel: LiveChannel) => void;
  /** Pausa a prévia enquanto o player em tela cheia está aberto. */
  covered: boolean;
}

export function LiveTvView({
  channels,
  totalChannelsInDb,
  categorySummary,
  hiddenCategories,
  favoriteChannelIds,
  onToggleFavorite,
  onOpenFullscreenPlayer,
  covered,
}: LiveTvViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");
  const [filterQuery, setFilterQuery] = useState("");
  const [selectedChannelId, setSelectedChannelId] = useState<string>(channels[0]?.id ?? "");
  const [previewMuted, setPreviewMuted] = useState(true);

  // Consulta sob demanda no SQLite quando o banco tem mais canais do que a janela inicial
  const needsServerQuery = totalChannelsInDb > channels.length;
  const [remoteChannels, setRemoteChannels] = useState<LiveChannel[] | null>(null);
  const [remoteTotal, setRemoteTotal] = useState<number>(totalChannelsInDb);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteLimit, setRemoteLimit] = useState(300);

  useEffect(() => {
    setRemoteLimit(300);
  }, [selectedCategory, filterQuery]);

  useEffect(() => {
    if (!needsServerQuery) {
      setRemoteChannels(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoadingRemote(true);
      const sp = new URLSearchParams({
        type: "live",
        limit: String(remoteLimit),
        offset: "0",
      });
      if (selectedCategory !== "Todos") sp.set("category", selectedCategory);
      if (filterQuery.trim()) sp.set("q", filterQuery.trim());

      fetch(`/api/catalog?${sp.toString()}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((data: { items: LiveChannel[]; total: number }) => {
          setRemoteChannels(data.items);
          setRemoteTotal(data.total);
        })
        .catch(() => {})
        .finally(() => setLoadingRemote(false));
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [needsServerQuery, selectedCategory, filterQuery, remoteLimit, hiddenCategories]);

  const categories = useMemo(() => {
    const visibleSummary = categorySummary
      .map((c) => c.name)
      .filter((name) => !hiddenCategories.includes(name));
    const fallbackUnique = Array.from(new Set(channels.map((c) => c.category)));
    const source = visibleSummary.length > 0 ? visibleSummary : fallbackUnique;
    return ["Todos", "Favoritos", ...source];
  }, [categorySummary, hiddenCategories, channels]);

  const filteredChannels = useMemo(() => {
    if (needsServerQuery && remoteChannels !== null) {
      return remoteChannels;
    }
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
  }, [needsServerQuery, remoteChannels, channels, selectedCategory, favoriteChannelIds, filterQuery]);

  const activeChannel =
    filteredChannels.find((c) => c.id === selectedChannelId) ?? filteredChannels[0] ?? channels[0];

  const hasMoreRemote =
    needsServerQuery && remoteChannels !== null && remoteChannels.length < remoteTotal;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">TV ao vivo</h1>
          <span className="text-sm font-medium text-muted tabular-nums">
            {needsServerQuery ? remoteTotal.toLocaleString("pt-BR") : filteredChannels.length}{" "}
            canais
          </span>
        </div>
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
          {loadingRemote && (
            <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted" />
          )}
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

        {/* Guia de canais virtualizado (suporta 25.000+ canais liso a 60fps) */}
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
            <>
              <VirtualChannelList
                channels={filteredChannels}
                activeChannelId={activeChannel?.id ?? ""}
                favoriteChannelIds={favoriteChannelIds}
                onSelectChannel={(ch) => setSelectedChannelId(ch.id)}
                onOpenFullscreen={onOpenFullscreenPlayer}
                onToggleFavorite={onToggleFavorite}
              />
              {hasMoreRemote && (
                <div className="mt-4 flex justify-center">
                  <button
                    onClick={() => setRemoteLimit((l) => l + 400)}
                    className={secondaryButton}
                  >
                    Carregar mais canais ({filteredChannels.length} de {remoteTotal})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
