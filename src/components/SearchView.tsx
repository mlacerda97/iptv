"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { LiveChannel, VodItem } from "@/types/iptv";
import { ChannelCard, PosterCard } from "./MediaArtwork";
import { chipClass, posterGrid } from "./CatalogView";

interface SearchViewProps {
  channels: LiveChannel[];
  vodItems: VodItem[];
  totalInDb: number;
  onPlayChannel: (channel: LiveChannel) => void;
  onSelectVodDetail: (item: VodItem) => void;
}

const SUGGESTIONS = ["4K", "Esportes", "Ficção", "Cinema", "Sintel", "Notícias", "Infantil"];

export function SearchView({
  channels,
  vodItems,
  totalInDb,
  onPlayChannel,
  onSelectVodDetail,
}: SearchViewProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const [serverChannels, setServerChannels] = useState<LiveChannel[] | null>(null);
  const [serverVod, setServerVod] = useState<VodItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Busca direto no SQLite quando há texto (encontra em 25.000+ itens em <10ms)
  useEffect(() => {
    if (!q) {
      setServerChannels(null);
      setServerVod(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const [liveRes, movieRes, seriesRes] = await Promise.all([
          fetch(`/api/catalog?type=live&limit=40&q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
          }),
          fetch(`/api/catalog?type=movie&limit=40&q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
          }),
          fetch(`/api/catalog?type=series&limit=40&q=${encodeURIComponent(q)}`, {
            signal: controller.signal,
          }),
        ]);

        if (liveRes.ok) {
          const liveData = (await liveRes.json()) as { items: LiveChannel[] };
          setServerChannels(liveData.items);
        }
        const combinedVod: VodItem[] = [];
        if (movieRes.ok) {
          const movieData = (await movieRes.json()) as { items: VodItem[] };
          combinedVod.push(...movieData.items);
        }
        if (seriesRes.ok) {
          const seriesData = (await seriesRes.json()) as { items: VodItem[] };
          combinedVod.push(...seriesData.items);
        }
        setServerVod(combinedVod);
      } catch {
        // fallback silencioso para filtro local
      } finally {
        setSearching(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const matchingChannels = useMemo(() => {
    if (!q) return channels.slice(0, 4);
    if (serverChannels !== null) return serverChannels;
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.currentProgram.title.toLowerCase().includes(q) ||
        c.quality.toLowerCase().includes(q)
    );
  }, [channels, q, serverChannels]);

  const matchingVod = useMemo(() => {
    if (!q) return vodItems;
    if (serverVod !== null) return serverVod;
    return vodItems.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.synopsis.toLowerCase().includes(q) ||
        v.genres.some((g) => g.toLowerCase().includes(q)) ||
        v.qualityBadges.some((b) => b.toLowerCase().includes(q))
    );
  }, [vodItems, q, serverVod]);

  const nothing = !searching && matchingChannels.length === 0 && matchingVod.length === 0;

  return (
    <div>
      <h1 className="sr-only">Buscar</h1>
      <div className="relative">
        <Search className="pointer-events-none absolute left-0 top-1/2 h-7 w-7 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar canais, filmes, séries ou gêneros"
          placeholder={`Buscar em ${totalInDb.toLocaleString("pt-BR")} canais, filmes e séries`}
          className="h-18 w-full border-b-2 border-line bg-transparent pl-11 pr-12 text-2xl font-semibold text-white caret-lamp outline-none transition-colors placeholder:text-muted focus:border-white sm:text-3xl"
        />
        {searching ? (
          <Loader2 className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-muted" />
        ) : query ? (
          <button
            onClick={() => setQuery("")}
            aria-label="Limpar busca"
            className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-soft hover:bg-raised hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {SUGGESTIONS.map((tag) => {
          const active = q === tag.toLowerCase();
          return (
            <button
              key={tag}
              onClick={() => setQuery(active ? "" : tag)}
              aria-pressed={active}
              className={chipClass(active)}
            >
              {tag}
            </button>
          );
        })}
      </div>

      <p role="status" className="sr-only">
        {q ? `${matchingChannels.length + matchingVod.length} resultados` : ""}
      </p>

      {nothing && (
        <div className="py-24 text-center">
          <p className="text-xl font-bold">Nada encontrado para “{query.trim()}”</p>
          <p className="mt-2 text-muted">Tente outro nome ou escolha uma das sugestões acima.</p>
        </div>
      )}

      {matchingVod.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-xl font-bold sm:text-2xl">Filmes e séries</h2>
          <div className={posterGrid}>
            {matchingVod.map((item) => (
              <PosterCard key={item.id} item={item} onSelect={onSelectVodDetail} />
            ))}
          </div>
        </section>
      )}

      {matchingChannels.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-bold sm:text-2xl">Ao vivo agora</h2>
          <div className="grid grid-cols-1 gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
            {matchingChannels.map((ch) => (
              <ChannelCard
                key={ch.id}
                channel={ch}
                onPlay={onPlayChannel}
                className="w-full min-w-0"
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
