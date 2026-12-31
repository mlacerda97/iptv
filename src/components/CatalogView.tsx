"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Info, Loader2, Play, Plus, X } from "lucide-react";
import { Episode, VodItem } from "@/types/iptv";
import { getTitleStyle } from "@/lib/fonts";
import { Backdrop, MetaLine, PosterCard, ProgressBar, TitleArt } from "./MediaArtwork";
import { HeroCopy, primaryButton, secondaryButton } from "./HomeView";

interface CatalogViewProps {
  mode: "movie" | "series";
  items: VodItem[];
  totalVodInDb?: number;
  myListIds: string[];
  onSelectDetail: (item: VodItem) => void;
  onPlayVod: (item: VodItem) => void;
}

export const chipClass = (active: boolean) =>
  `inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
    active ? "bg-white text-black" : "bg-raised text-soft hover:bg-line hover:text-white"
  }`;

export const posterGrid =
  "grid grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))] gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] sm:gap-4";

export function CatalogView({
  mode,
  items,
  totalVodInDb = 0,
  myListIds,
  onSelectDetail,
  onPlayVod,
}: CatalogViewProps) {
  const [selectedGenre, setSelectedGenre] = useState("Todos");
  const [selectedCollection, setSelectedCollection] = useState("Todas");
  const [onlyMyList, setOnlyMyList] = useState(false);
  const [remoteLimit, setRemoteLimit] = useState(120);
  const [remoteItems, setRemoteItems] = useState<VodItem[] | null>(null);
  const [remoteTotal, setRemoteTotal] = useState<number>(0);

  const needsServerQuery = totalVodInDb > items.length;

  useEffect(() => {
    setRemoteLimit(120);
  }, [mode, selectedGenre, onlyMyList]);

  useEffect(() => {
    if (!needsServerQuery) {
      setRemoteItems(null);
      return;
    }
    const controller = new AbortController();
    const sp = new URLSearchParams({
      type: mode,
      limit: String(remoteLimit),
      offset: "0",
    });
    if (selectedGenre !== "Todos") sp.set("category", selectedGenre);
    if (onlyMyList) sp.set("favoritesOnly", "1");

    fetch(`/api/catalog?${sp.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: { items: VodItem[]; total: number }) => {
        setRemoteItems(data.items);
        setRemoteTotal(data.total);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [needsServerQuery, mode, selectedGenre, onlyMyList, remoteLimit]);

  const filteredByType = useMemo(() => items.filter((item) => item.type === mode), [items, mode]);
  const myListCount = filteredByType.filter((item) => myListIds.includes(item.id)).length;
  // O destaque de cada página é o título mais bem avaliado daquele tipo
  const hero = useMemo(
    () => [...filteredByType].sort((a, b) => Number(b.score) - Number(a.score))[0],
    [filteredByType]
  );

  const genres = useMemo(() => {
    const all = new Set<string>();
    filteredByType.forEach((item) => item.genres.forEach((g) => all.add(g)));
    return ["Todos", ...Array.from(all)];
  }, [filteredByType]);

  const collections = useMemo(() => {
    const all = new Set<string>();
    filteredByType.forEach((item) => {
      if (item.collection) all.add(item.collection);
    });
    return ["Todas", ...Array.from(all)];
  }, [filteredByType]);

  const topTen = useMemo(
    () =>
      [...filteredByType]
        .sort((a, b) => Number(b.score) - Number(a.score))
        .slice(0, 10),
    [filteredByType]
  );

  // Ao trocar entre Filmes e Séries, o gênero ou coleção escolhido pode não existir
  const genre = genres.includes(selectedGenre) ? selectedGenre : "Todos";
  const collection = collections.includes(selectedCollection)
    ? selectedCollection
    : "Todas";

  const visibleItems =
    needsServerQuery && remoteItems !== null
      ? remoteItems.filter(
          (item) => collection === "Todas" || item.collection === collection
        )
      : filteredByType.filter(
          (item) =>
            (genre === "Todos" || item.genres.includes(genre)) &&
            (collection === "Todas" || item.collection === collection) &&
            (!onlyMyList || myListIds.includes(item.id))
        );

  const hasMoreRemote =
    needsServerQuery && remoteItems !== null && remoteItems.length < remoteTotal;

  return (
    <div className={`pb-12 ${hero ? "" : "pt-[calc(var(--header-h)+1.5rem)]"}`}>
      {hero && (
        <section className="relative flex h-[68svh] min-h-[30rem] max-h-[44rem] items-end">
          <Backdrop
            id={hero.id}
            imageUrl={hero.posterUrl}
            accentFrom={hero.accentFrom}
            accentTo={hero.accentTo}
            width={2000}
            eager
          />
          <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/30 via-45% to-transparent max-md:hidden" />
          <div className="absolute inset-0 bg-linear-to-t from-canvas via-canvas/45 via-35% to-transparent max-md:via-canvas/80" />
          <div className="relative w-full px-[var(--gutter)] pb-10">
            <HeroCopy item={hero}>
              <button onClick={() => onPlayVod(hero)} className={primaryButton}>
                <Play className="h-5 w-5 fill-black" />
                {hero.continueWatchingProgress ? "Continuar" : "Assistir"}
              </button>
              <button onClick={() => onSelectDetail(hero)} className={secondaryButton}>
                <Info className="h-5 w-5" />
                Detalhes
              </button>
            </HeroCopy>
          </div>
        </section>
      )}

      {topTen.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 px-[var(--gutter)] text-xl font-bold tracking-[-0.01em] sm:text-2xl">
            {mode === "movie" ? "Top 10 Filmes" : "Top 10 Séries"}
          </h2>
          <div className="rail">
            {topTen.map((item, i) => (
              <div key={item.id} className="flex items-end">
                <span
                  aria-hidden="true"
                  className={`rank-numeral -mr-4 select-none text-[8.5rem] font-black leading-[0.74] tracking-[-0.08em] sm:-mr-5 sm:text-[11rem] ${
                    i === 9 ? "tracking-[-0.14em]" : ""
                  }`}
                >
                  {i + 1}
                </span>
                <PosterCard
                  item={item}
                  onSelect={onSelectDetail}
                  className="relative w-[8.75rem] sm:w-[11.5rem]"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="px-[var(--gutter)]">
        <h2 className="text-2xl font-bold tracking-[-0.01em]">
          {mode === "movie" ? "Todos os filmes" : "Todas as séries"}
        </h2>

        {/* Filtro por Coleção / Hub */}
        {collections.length > 1 && (
          <div className="no-scrollbar -mx-[var(--gutter)] mt-3 flex gap-2 overflow-x-auto px-[var(--gutter)] py-1">
            {collections.map((c) => (
              <button
                key={c}
                onClick={() => setSelectedCollection(c)}
                aria-pressed={collection === c}
                className={`inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors ${
                  collection === c
                    ? "bg-lamp text-black"
                    : "bg-surface text-soft hover:bg-raised hover:text-white"
                }`}
              >
                {c === "Todas" ? "Todas as coleções" : c}
              </button>
            ))}
          </div>
        )}

        <div className="no-scrollbar -mx-[var(--gutter)] mt-2 flex gap-2 overflow-x-auto px-[var(--gutter)] py-2">
          <button
            onClick={() => setOnlyMyList((v) => !v)}
            aria-pressed={onlyMyList}
            className={chipClass(onlyMyList)}
          >
            {onlyMyList ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            Minha lista ({myListCount})
          </button>
          <span className="mx-1 my-2 w-px shrink-0 bg-line" />
          {genres.map((g) => (
            <button
              key={g}
              onClick={() => setSelectedGenre(g)}
              aria-pressed={genre === g}
              className={chipClass(genre === g)}
            >
              {g}
            </button>
          ))}
        </div>

        {visibleItems.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-lg font-semibold">Nenhum título com esses filtros</p>
            <button
              onClick={() => {
                setSelectedGenre("Todos");
                setSelectedCollection("Todas");
                setOnlyMyList(false);
              }}
              className={secondaryButton}
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <>
            <div className={`mt-5 ${posterGrid}`}>
              {visibleItems.map((item) => (
                <PosterCard key={item.id} item={item} onSelect={onSelectDetail} />
              ))}
            </div>
            {hasMoreRemote && (
              <div className="mt-8 flex justify-center">
                <button
                  onClick={() => setRemoteLimit((l) => l + 120)}
                  className={secondaryButton}
                >
                  Carregar mais ({visibleItems.length} de {remoteTotal.toLocaleString("pt-BR")})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface VodDetailModalProps {
  item: VodItem | null;
  isInMyList: boolean;
  onClose: () => void;
  onToggleMyList: (id: string) => void;
  onPlayVod: (item: VodItem, episode?: Episode) => void;
}

export function VodDetailModal(props: VodDetailModalProps) {
  if (!props.item) return null;
  return <VodDetailSheet key={props.item.id} {...props} item={props.item} />;
}

function VodDetailSheet({
  item,
  isInMyList,
  onClose,
  onToggleMyList,
  onPlayVod,
}: VodDetailModalProps & { item: VodItem }) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [loadedEpisodes, setLoadedEpisodes] = useState<Episode[]>(item.episodes ?? []);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);

  useEffect(() => {
    if (
      item.type !== "series" ||
      !item.xtreamSeriesId ||
      (item.episodes && item.episodes.length > 0)
    ) {
      return;
    }
    let cancelled = false;
    setLoadingEpisodes(true);
    fetch(
      `/api/xtream/series?playlistId=${encodeURIComponent(
        item.playlistId
      )}&seriesId=${encodeURIComponent(item.xtreamSeriesId)}`
    )
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: { episodes?: Episode[] }) => {
        if (!cancelled && Array.isArray(data.episodes)) {
          setLoadedEpisodes(data.episodes);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item]);

  const seasons = useMemo(
    () => Array.from(new Set(loadedEpisodes.map((e) => e.season))).sort((a, b) => a - b),
    [loadedEpisodes]
  );
  const [activeSeason, setActiveSeason] = useState<number>(seasons[0] ?? 1);
  const effectiveSeason = seasons.includes(activeSeason) ? activeSeason : (seasons[0] ?? 1);
  const seasonEpisodes = loadedEpisodes.filter((e) => e.season === effectiveSeason);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={item.title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="sheet no-scrollbar m-auto max-h-[calc(100dvh-4rem)] w-[min(56rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl bg-surface text-ink max-md:mb-0 max-md:mt-10 max-md:max-h-[calc(100dvh-2.5rem)] max-md:w-full max-md:max-w-none max-md:rounded-b-none"
    >
      <div className="relative flex aspect-[4/3] items-end sm:aspect-[2/1]">
        <Backdrop
          id={item.id}
          imageUrl={item.posterUrl}
          accentFrom={item.accentFrom}
          accentTo={item.accentTo}
          width={1400}
          eager
        />
        <div className="absolute inset-0 bg-linear-to-t from-surface via-surface/35 via-40% to-transparent" />

        <button
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="relative w-full px-5 pb-6 sm:px-10">
          <h2 className="max-w-[28rem] text-white [text-shadow:0_2px_24px_rgb(0_0_0/0.45)]">
            <TitleArt
              id={item.id}
              title={item.title}
              style={{
                fontSize: `calc(${getTitleStyle(item.id).size / 16} * clamp(2.25rem, 5vw, 3.25rem))`,
              }}
            />
          </h2>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              autoFocus
              onClick={() =>
                onPlayVod(
                  item,
                  // Retoma o episódio em andamento, se houver
                  loadedEpisodes.find((e) => e.progress && e.progress > 0 && e.progress < 100) ??
                    seasonEpisodes[0]
                )
              }
              className={primaryButton}
            >
              <Play className="h-5 w-5 fill-black" />
              {item.continueWatchingProgress ? "Continuar" : "Assistir"}
            </button>
            <button
              onClick={() => onToggleMyList(item.id)}
              aria-pressed={isInMyList}
              className={secondaryButton}
            >
              {isInMyList ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              Minha lista
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-x-10 gap-y-5 px-5 pb-8 sm:px-10 md:grid-cols-[1fr_15rem]">
        <div>
          <MetaLine item={item} />
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-soft">{item.synopsis}</p>
          {item.continueWatchingProgress ? (
            <div className="mt-5 flex items-center gap-3 text-sm text-muted">
              <ProgressBar value={item.continueWatchingProgress} className="w-40" />
              {item.continueWatchingLabel}
            </div>
          ) : null}
        </div>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-muted">Gêneros</dt>
            <dd className="mt-0.5 text-soft">{item.genres.join(", ")}</dd>
          </div>
          <div>
            <dt className="text-muted">Áudio e vídeo</dt>
            <dd className="mt-0.5 text-soft">{item.qualityBadges.join(", ")}</dd>
          </div>
        </dl>
      </div>

      {item.type === "series" && (loadingEpisodes || seasons.length > 0) && (
        <div className="px-5 pb-10 sm:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <h3 className="text-xl font-bold">Episódios</h3>
            {loadingEpisodes ? (
              <span className="inline-flex items-center gap-2 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando temporadas do servidor...
              </span>
            ) : (
              <div className="flex gap-2">
                {seasons.map((s) => (
                  <button
                    key={s}
                    onClick={() => setActiveSeason(s)}
                    aria-pressed={effectiveSeason === s}
                    className={chipClass(effectiveSeason === s)}
                  >
                    Temporada {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ul className="-mx-3 mt-2">
            {seasonEpisodes.map((ep) => (
              <li key={ep.id}>
                <button
                  onClick={() => onPlayVod(item, ep)}
                  className="group flex w-full items-center gap-4 rounded-xl p-3 text-left transition-colors hover:bg-raised"
                >
                  <span className="w-5 shrink-0 text-center text-lg font-semibold text-muted max-sm:hidden">
                    {ep.episode}
                  </span>
                  <span className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-md sm:w-40">
                    <Backdrop
                      id={item.id}
                      accentFrom={item.accentFrom}
                      accentTo={item.accentTo}
                      focus={`${(ep.episode * 37) % 100}% 60%`}
                      className="scale-[1.6]"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/45">
                      <Play className="h-7 w-7 fill-white text-white" />
                    </span>
                    {ep.progress ? (
                      <ProgressBar value={ep.progress} className="absolute inset-x-2 bottom-2" />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold">
                        <span className="sm:hidden">{ep.episode}. </span>
                        {ep.title}
                      </span>
                      <span className="shrink-0 text-sm text-muted">{ep.duration}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">
                      {ep.synopsis}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </dialog>
  );
}
