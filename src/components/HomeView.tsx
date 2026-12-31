"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Info, Pause, Play, Plus } from "lucide-react";
import { LiveChannel, VodItem } from "@/types/iptv";
import { getTitleStyle } from "@/lib/fonts";
import {
  Backdrop,
  ChannelCard,
  ContinueCard,
  MetaLine,
  PosterCard,
  TitleArt,
} from "./MediaArtwork";

const HERO_SECONDS = 10;

interface HomeViewProps {
  channels: LiveChannel[];
  vodItems: VodItem[];
  myListIds: string[];
  /** Verdadeiro quando há detalhes ou player por cima da tela. */
  covered: boolean;
  onToggleMyList: (id: string) => void;
  onPlayChannel: (channel: LiveChannel) => void;
  onPlayVod: (item: VodItem) => void;
  onSelectVodDetail: (item: VodItem) => void;
  onGoToLiveTv: () => void;
}

function Rail({
  title,
  actionLabel,
  onAction,
  children,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const update = () =>
      setEdges({
        left: rail.scrollLeft > 8,
        right: rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 8,
      });
    update();
    rail.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    return () => {
      rail.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [children]);

  const scroll = (dir: -1 | 1) => {
    const rail = railRef.current;
    rail?.scrollBy({ left: dir * rail.clientWidth * 0.8, behavior: "smooth" });
  };

  const arrow =
    "absolute inset-y-0 z-10 hidden w-[var(--gutter)] items-center justify-center text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover/rail:opacity-100 [@media(hover:hover)]:flex";

  return (
    <section className="group/rail">
      <div className="mb-3 flex items-center gap-4 px-[var(--gutter)]">
        <h2 className="text-xl font-bold tracking-[-0.01em] sm:text-2xl">{title}</h2>
        {actionLabel && onAction && (
          <button
            onClick={onAction}
            className="flex h-11 items-center gap-1 rounded-md text-sm font-semibold text-muted transition-colors hover:text-white"
          >
            {actionLabel}
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="relative">
        {edges.left && (
          <button
            onClick={() => scroll(-1)}
            aria-label={`Voltar em ${title}`}
            className={`left-0 bg-linear-to-r from-canvas to-transparent ${arrow}`}
          >
            <ChevronLeft className="h-9 w-9" />
          </button>
        )}
        <div ref={railRef} className="rail">
          {children}
        </div>
        {edges.right && (
          <button
            onClick={() => scroll(1)}
            aria-label={`Avançar em ${title}`}
            className={`right-0 bg-linear-to-l from-canvas to-transparent ${arrow}`}
          >
            <ChevronRight className="h-9 w-9" />
          </button>
        )}
      </div>
    </section>
  );
}

export function HeroCopy({
  item,
  children,
}: {
  item: VodItem;
  children: React.ReactNode;
}) {
  return (
    <div className="flex max-w-[38rem] flex-col items-start gap-5 max-md:mx-auto max-md:items-center max-md:text-center">
      <h1 className="text-white [text-shadow:0_2px_24px_rgb(0_0_0/0.45)]">
        <TitleArt
          id={item.id}
          title={item.title}
          style={{
            fontSize: `calc(${getTitleStyle(item.id).size / 16} * clamp(2.75rem, 4.8vw, 4.25rem))`,
          }}
        />
      </h1>
      <MetaLine item={item} className="max-md:justify-center" />
      <p className="line-clamp-3 text-base leading-relaxed text-soft max-md:line-clamp-2 lg:text-lg lg:leading-relaxed">
        {item.synopsis}
      </p>
      <div className="flex flex-wrap items-center gap-3 max-md:justify-center max-sm:gap-2">{children}</div>
    </div>
  );
}

export const primaryButton =
  "inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-lg bg-white px-6 text-base max-sm:gap-2 max-sm:px-4 font-bold text-black transition-colors hover:bg-white/80";
export const secondaryButton =
  "inline-flex h-12 items-center gap-2.5 whitespace-nowrap rounded-lg bg-white/20 px-5 text-base max-sm:gap-2 max-sm:px-4 font-semibold text-white transition-colors hover:bg-white/30";

export function HomeView({
  channels,
  vodItems,
  myListIds,
  covered,
  onToggleMyList,
  onPlayChannel,
  onPlayVod,
  onSelectVodDetail,
  onGoToLiveTv,
}: HomeViewProps) {
  const featured = useMemo(() => vodItems.filter((v) => v.featured), [vodItems]);
  const [heroIndex, setHeroIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const hero = featured[heroIndex] ?? vodItems[0];
  const running = featured.length > 1 && !stopped && !engaged && !covered;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setStopped(true);
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(
      () => setHeroIndex((i) => (i + 1) % featured.length),
      HERO_SECONDS * 1000
    );
    return () => clearTimeout(timer);
  }, [running, heroIndex, featured.length]);

  const continueWatching = vodItems.filter((v) => (v.continueWatchingProgress ?? 0) > 0);
  const myList = vodItems.filter((v) => myListIds.includes(v.id));
  const movies = vodItems.filter((v) => v.type === "movie");
  const series = vodItems.filter((v) => v.type === "series");
  const topMovies = [...movies]
    .sort((a, b) => Number(b.score) - Number(a.score))
    .slice(0, 10);
  const topSeries = [...series]
    .sort((a, b) => Number(b.score) - Number(a.score))
    .slice(0, 10);
  const recentAdditions = [...vodItems]
    .sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0))
    .slice(0, 12);
  const collections = useMemo(() => {
    const unique = Array.from(
      new Set(vodItems.map((v) => v.collection).filter((c): c is string => Boolean(c)))
    );
    return ["Todas", ...unique];
  }, [vodItems]);
  const [selectedCollection, setSelectedCollection] = useState("Todas");
  const collectionItems =
    selectedCollection === "Todas"
      ? recentAdditions
      : vodItems.filter((v) => v.collection === selectedCollection);
  const inList = hero ? myListIds.includes(hero.id) : false;
  const posterWidth = "w-[8.75rem] sm:w-[11.5rem]";

  if (channels.length === 0 && vodItems.length === 0) {
    return (
      <div className="flex min-h-[75vh] flex-col items-center justify-center px-[var(--gutter)] pt-[var(--header-h)] text-center">
        <div className="flex items-center text-4xl font-black tracking-[-0.04em] text-white">
          lumina<span className="ml-0.5 h-2.5 w-2.5 rounded-full bg-lamp" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-white sm:text-3xl">
          Seu catálogo está vazio
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-soft">
          Nenhum canal, filme ou série cadastrado no momento. Adicione uma fonte no painel administrativo ou em suas listas para começar a assistir.
        </p>
      </div>
    );
  }

  return (
    <div>
      {hero && (
        <section
          aria-label="Destaques"
          className="relative flex h-[82svh] min-h-[34rem] max-h-[58rem] items-end md:h-[92svh]"
        >
          {featured.map((item, i) => (
            <div
              key={item.id}
              className={`absolute inset-0 overflow-hidden transition-opacity duration-1000 ${
                i === heroIndex ? "opacity-100" : "opacity-0"
              }`}
            >
              <Backdrop
                id={item.id}
                accentFrom={item.accentFrom}
                accentTo={item.accentTo}
                width={2000}
                eager
                className={i === heroIndex ? "hero-drift" : ""}
              />
            </div>
          ))}
          <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/30 via-45% to-transparent max-md:hidden" />
          <div className="absolute inset-0 bg-linear-to-t from-canvas via-canvas/45 via-35% to-transparent max-md:via-canvas/80" />

          <div
            onMouseEnter={() => setEngaged(true)}
            onMouseLeave={() => setEngaged(false)}
            onFocus={() => setEngaged(true)}
            onBlur={() => setEngaged(false)}
            className="relative w-full px-[var(--gutter)] pb-8 md:pb-36"
          >
            <HeroCopy item={hero}>
              <button onClick={() => onPlayVod(hero)} className={primaryButton}>
                <Play className="h-5 w-5 fill-black" />
                {hero.continueWatchingProgress ? "Continuar" : "Assistir"}
              </button>
              <button onClick={() => onSelectVodDetail(hero)} className={secondaryButton}>
                <Info className="h-5 w-5" />
                Detalhes
              </button>
              <button
                onClick={() => onToggleMyList(hero.id)}
                aria-pressed={inList}
                aria-label="Minha lista"
                title={inList ? "Remover da minha lista" : "Adicionar à minha lista"}
                className={`${secondaryButton} w-12 justify-center !px-0`}
              >
                {inList ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              </button>
            </HeroCopy>

            {featured.length > 1 && (
              <div className="mt-5 flex items-center max-md:justify-center md:absolute md:bottom-36 md:right-[var(--gutter)] md:mt-0">
                {featured.map((item, i) => (
                  <button
                    key={item.id}
                    onClick={() => setHeroIndex(i)}
                    aria-label={`Ver destaque ${item.title}`}
                    aria-current={i === heroIndex}
                    className="flex h-11 items-center px-1"
                  >
                    <span
                      className={`block h-1 overflow-hidden rounded-full bg-white/35 transition-[width] duration-500 ${
                        i === heroIndex ? "w-10" : "w-4"
                      }`}
                    >
                      {i === heroIndex && (
                        <span
                          key={String(running)}
                          className={`block h-full bg-white ${running ? "hero-timer" : ""}`}
                          style={{ animationDuration: `${HERO_SECONDS}s` }}
                        />
                      )}
                    </span>
                  </button>
                ))}
                <button
                  onClick={() => setStopped((s) => !s)}
                  aria-label={stopped ? "Retomar troca de destaques" : "Pausar troca de destaques"}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:text-white"
                >
                  {stopped ? (
                    <Play className="h-4 w-4 fill-current" />
                  ) : (
                    <Pause className="h-4 w-4 fill-current" />
                  )}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      <div
        className={`relative z-10 space-y-11 pb-12 max-md:pt-4 md:space-y-14 ${
          hero ? "md:-mt-24" : "pt-[calc(var(--header-h)+2rem)]"
        }`}
      >
        {continueWatching.length > 0 && (
          <Rail title="Continuar assistindo">
            {continueWatching.map((item) => (
              <ContinueCard key={item.id} item={item} onPlay={onPlayVod} />
            ))}
          </Rail>
        )}

        {channels.length > 0 && (
          <Rail title="Ao vivo agora" actionLabel="Ver guia" onAction={onGoToLiveTv}>
            {channels.slice(0, 8).map((ch) => (
              <ChannelCard key={ch.id} channel={ch} onPlay={onPlayChannel} />
            ))}
          </Rail>
        )}

        {collections.length > 1 && (
          <section className="space-y-4">
            <div className="px-[var(--gutter)]">
              <h2 className="text-xl font-bold tracking-[-0.01em] sm:text-2xl">
                Novidades & Coleções
              </h2>
              <div className="no-scrollbar -mx-[var(--gutter)] mt-3 flex gap-2 overflow-x-auto px-[var(--gutter)] py-1">
                {collections.map((col) => (
                  <button
                    key={col}
                    onClick={() => setSelectedCollection(col)}
                    aria-pressed={selectedCollection === col}
                    className={`inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors ${
                      selectedCollection === col
                        ? "bg-white text-black"
                        : "bg-raised text-soft hover:bg-line hover:text-white"
                    }`}
                  >
                    {col === "Todas" ? "Atualizados recentemente" : col}
                  </button>
                ))}
              </div>
            </div>
            <div className="rail">
              {collectionItems.map((item) => (
                <PosterCard
                  key={item.id}
                  item={item}
                  onSelect={onSelectVodDetail}
                  className={posterWidth}
                />
              ))}
            </div>
          </section>
        )}

        {topMovies.length > 0 && (
          <Rail title="Top 10 Filmes">
            {topMovies.map((item, i) => (
              <div key={item.id} className="flex items-end">
                <span
                  aria-hidden="true"
                  className={`rank-numeral -mr-4 select-none text-[9rem] font-black leading-[0.74] tracking-[-0.08em] sm:-mr-5 sm:text-[12rem] ${
                    i === 9 ? "tracking-[-0.14em]" : ""
                  }`}
                >
                  {i + 1}
                </span>
                <PosterCard
                  item={item}
                  onSelect={onSelectVodDetail}
                  className={`relative ${posterWidth}`}
                />
              </div>
            ))}
          </Rail>
        )}

        {topSeries.length > 0 && (
          <Rail title="Top 10 Séries">
            {topSeries.map((item, i) => (
              <div key={item.id} className="flex items-end">
                <span
                  aria-hidden="true"
                  className={`rank-numeral -mr-4 select-none text-[9rem] font-black leading-[0.74] tracking-[-0.08em] sm:-mr-5 sm:text-[12rem] ${
                    i === 9 ? "tracking-[-0.14em]" : ""
                  }`}
                >
                  {i + 1}
                </span>
                <PosterCard
                  item={item}
                  onSelect={onSelectVodDetail}
                  className={`relative ${posterWidth}`}
                />
              </div>
            ))}
          </Rail>
        )}

        {myList.length > 0 && (
          <Rail title="Minha lista">
            {myList.map((item) => (
              <PosterCard key={item.id} item={item} onSelect={onSelectVodDetail} className={posterWidth} />
            ))}
          </Rail>
        )}

        {movies.length > 0 && (
          <Rail title="Filmes">
            {movies.map((item) => (
              <PosterCard key={item.id} item={item} onSelect={onSelectVodDetail} className={posterWidth} />
            ))}
          </Rail>
        )}

        {series.length > 0 && (
          <Rail title="Séries para maratonar">
            {series.map((item) => (
              <PosterCard key={item.id} item={item} onSelect={onSelectVodDetail} className={posterWidth} />
            ))}
          </Rail>
        )}
      </div>
    </div>
  );
}
