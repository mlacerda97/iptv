"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  INITIAL_CHANNELS,
  INITIAL_DEVICES,
  INITIAL_PLAYLISTS,
  INITIAL_VOD_ITEMS,
} from "@/data/mockCatalog";
import {
  ActivePlayback,
  Episode,
  LiveChannel,
  PairedDevice,
  PlaylistSource,
  VodItem,
} from "@/types/iptv";
import { useSpatialNavigation } from "@/lib/useSpatialNavigation";
import { NavSection, SidebarNav } from "@/components/SidebarNav";
import { HomeView } from "@/components/HomeView";
import { LiveTvView } from "@/components/LiveTvView";
import { CatalogView, VodDetailModal } from "@/components/CatalogView";
import { SearchView } from "@/components/SearchView";
import {
  AdminPanelView,
  EpgSyncPayload,
  ImportRequestPayload,
} from "@/components/AdminPanelView";
import { VideoPlayerModal } from "@/components/VideoPlayerModal";
import { AuthScreen } from "@/components/AuthScreen";

interface BootstrapResponse {
  authenticated?: boolean;
  user?: {
    id: string;
    name: string;
    email: string;
    role?: "admin" | "user";
    isDemo: boolean;
  } | null;
  playlists: PlaylistSource[];
  channels: LiveChannel[];
  vodItems: VodItem[];
  favoriteChannelIds: string[];
  myListIds: string[];
  hiddenCategories: string[];
  pinCategories: string[];
  devices: PairedDevice[];
  totals?: {
    channels: number;
    vod: number;
    epg: { totalPrograms: number; distinctChannels: number };
  };
  categorySummary?: Array<{ name: string; count: number }>;
  platformSettings?: {
    allowUserPlaylists: boolean;
    dailySyncEnabled: boolean;
    dailySyncHour: string;
    lastDailySyncAt: string;
  };
}

export default function LuminaTvApp() {
  const [authState, setAuthState] = useState<"loading" | "guest" | "authenticated">(
    "loading"
  );
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    name: string;
    email: string;
    role?: "admin" | "user";
    isDemo: boolean;
  } | null>(null);
  const [section, setSection] = useState<NavSection>("home");
  const [tvMode, setTvMode] = useState(false);

  const [playlists, setPlaylists] = useState<PlaylistSource[]>(INITIAL_PLAYLISTS);
  const [channels, setChannels] = useState<LiveChannel[]>(INITIAL_CHANNELS);
  const [vodItems, setVodItems] = useState<VodItem[]>(INITIAL_VOD_ITEMS);
  const [devices, setDevices] = useState<PairedDevice[]>(INITIAL_DEVICES);
  const [totals, setTotals] = useState({
    channels: INITIAL_CHANNELS.length,
    vod: INITIAL_VOD_ITEMS.length,
    epg: { totalPrograms: 0, distinctChannels: 0 },
  });
  const [categorySummary, setCategorySummary] = useState<
    Array<{ name: string; count: number }>
  >([]);
  const [allowUserPlaylists, setAllowUserPlaylists] = useState(false);

  const [favoriteChannelIds, setFavoriteChannelIds] = useState<string[]>(
    INITIAL_CHANNELS.filter((c) => c.isFavorite).map((c) => c.id)
  );
  const [myListIds, setMyListIds] = useState<string[]>(["vod-1", "vod-3"]);
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([]);
  const [pinCategories, setPinCategories] = useState<string[]>([]);

  const [selectedVodDetail, setSelectedVodDetail] = useState<VodItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<ActivePlayback | null>(null);

  const applyBootstrap = useCallback((data: BootstrapResponse) => {
    if (data.user) setCurrentUser(data.user);
    setPlaylists(data.playlists);
    setChannels(data.channels);
    setVodItems(data.vodItems);
    setFavoriteChannelIds(data.favoriteChannelIds);
    setMyListIds(data.myListIds);
    setHiddenCategories(data.hiddenCategories);
    setPinCategories(data.pinCategories);
    setDevices(data.devices);
    if (data.totals) setTotals(data.totals);
    if (data.categorySummary) setCategorySummary(data.categorySummary);
    if (data.platformSettings) {
      setAllowUserPlaylists(data.platformSettings.allowUserPlaylists);
    }
    setAuthState("authenticated");
  }, []);

  // Verifica sessão atual e hidrata os dados do usuário no SQLite
  useEffect(() => {
    fetch("/api/bootstrap", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: BootstrapResponse) => {
        if (data.authenticated === false) {
          setAuthState("guest");
          return;
        }
        applyBootstrap(data);
      })
      .catch(() => {
        setAuthState("guest");
      });
  }, [applyBootstrap]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setCurrentUser(null);
    setActivePlayback(null);
    setSelectedVodDetail(null);
    setSection("home");
    setAuthState("guest");
  };

  useEffect(() => {
    // Ativa automaticamente o Modo TV quando rodando no Chromecast com Google TV / Android TV
    const ua = navigator.userAgent || "";
    if (/LuminaTV-AndroidTV|Android.*TV|GoogleTV|AFT[A-Z0-9]+|BRAVIA/i.test(ua)) {
      setTvMode(true);
    }
  }, []);

  useEffect(() => {
    document.body.dataset.tvMode = tvMode ? "true" : "false";
  }, [tvMode]);

  // Motor global de navegação espacial D-Pad (↑↓←→, Enter/OK, Voltar)
  const handleBackNavigation = useCallback(() => {
    if (section !== "home") {
      setSection("home");
      window.scrollTo({ top: 0 });
    }
  }, [section]);

  useSpatialNavigation({
    enabled: true,
    onBack: handleBackNavigation,
  });

  const visibleChannels = useMemo(
    () => channels.filter((c) => !hiddenCategories.includes(c.category)),
    [channels, hiddenCategories]
  );

  const handleToggleFavoriteChannel = (channelId: string) => {
    setFavoriteChannelIds((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId]
    );
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "favorite",
        mediaKey: channelId,
        mediaType: "live",
      }),
    }).catch(() => {});
  };

  const handleToggleMyList = (vodId: string) => {
    setMyListIds((prev) =>
      prev.includes(vodId) ? prev.filter((id) => id !== vodId) : [...prev, vodId]
    );
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "favorite",
        mediaKey: vodId,
        mediaType: "vod",
      }),
    }).catch(() => {});
  };

  const handlePlayChannel = (channel: LiveChannel) => {
    setActivePlayback({
      id: channel.id,
      channelId: channel.id,
      title: `${channel.number} · ${channel.name}`,
      subtitle: `${channel.currentProgram.title} (${channel.currentProgram.startTime}–${channel.currentProgram.endTime})`,
      streamUrl: channel.streamUrl,
      type: "live",
      quality: channel.quality,
      accentFrom: channel.accentFrom,
      accentTo: channel.accentTo,
    });
  };

  const handlePlayVod = (item: VodItem, episode?: Episode) => {
    const streamUrl = episode ? episode.streamUrl : item.streamUrl;
    if (!streamUrl) return;
    setSelectedVodDetail(null);
    setActivePlayback({
      id: item.id,
      title: episode
        ? `${item.title} · T${episode.season}E${episode.episode}`
        : item.title,
      subtitle: episode ? episode.title : `${item.year} · ${item.duration}`,
      streamUrl,
      type: item.type,
      quality: item.qualityBadges[0] ?? "HD",
      accentFrom: item.accentFrom,
      accentTo: item.accentTo,
    });
  };

  const handleProgressSave = useCallback(
    (playback: ActivePlayback, positionSeconds: number, durationSeconds: number) => {
      if (playback.type === "live" || durationSeconds <= 0) return;
      const progress = Math.max(
        1,
        Math.min(100, Math.round((positionSeconds / durationSeconds) * 100))
      );
      const remainingMin = Math.max(
        1,
        Math.round((durationSeconds - positionSeconds) / 60)
      );
      const label = progress >= 95 ? "Concluído" : `Restam ${remainingMin} min`;

      setVodItems((prev) =>
        prev.map((v) =>
          v.id === playback.id
            ? {
                ...v,
                continueWatchingProgress: progress,
                continueWatchingLabel: label,
                watchPositionSeconds: positionSeconds,
              }
            : v
        )
      );

      fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "history",
          mediaKey: playback.id,
          mediaType: playback.type,
          title: playback.title,
          positionSeconds,
          durationSeconds,
        }),
      }).catch(() => {});
    },
    []
  );

  const handleImportPlaylist = async (
    payload: ImportRequestPayload
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch("/api/playlists/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        bootstrap?: BootstrapResponse;
      };
      if (!res.ok) {
        return { ok: false, message: data.error || "Erro ao importar lista." };
      }
      if (data.bootstrap) applyBootstrap(data.bootstrap);
      return { ok: true, message: data.message || "Lista importada com sucesso!" };
    } catch {
      return {
        ok: false,
        message: "Não foi possível comunicar com o servidor local.",
      };
    }
  };

  const handleSyncPlaylist = async (
    playlistId: string
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        bootstrap?: BootstrapResponse;
      };
      if (!res.ok) {
        return { ok: false, message: data.error || "Erro ao ressincronizar lista." };
      }
      if (data.bootstrap) applyBootstrap(data.bootstrap);
      return { ok: true, message: data.message || "Lista atualizada!" };
    } catch {
      return { ok: false, message: "Falha de rede ao ressincronizar." };
    }
  };

  const handleSyncEpg = async (
    payload: EpgSyncPayload
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch("/api/epg/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        bootstrap?: BootstrapResponse;
      };
      if (!res.ok) {
        return { ok: false, message: data.error || "Erro ao sincronizar EPG XMLTV." };
      }
      if (data.bootstrap) applyBootstrap(data.bootstrap);
      return { ok: true, message: data.message || "EPG sincronizado com sucesso!" };
    } catch {
      return { ok: false, message: "Falha ao comunicar com o servidor de EPG." };
    }
  };

  const handleRemovePlaylist = async (playlistId: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
    setChannels((prev) => prev.filter((c) => c.playlistId !== playlistId));
    setVodItems((prev) => prev.filter((v) => v.playlistId !== playlistId));
    try {
      const res = await fetch(`/api/playlists/${encodeURIComponent(playlistId)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { bootstrap?: BootstrapResponse };
      if (res.ok && data.bootstrap) applyBootstrap(data.bootstrap);
    } catch {
      // ignore
    }
  };

  const handleToggleCategoryVisibility = (category: string) => {
    setHiddenCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category]
    );
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "category",
        category,
        field: "visible",
      }),
    }).catch(() => {});
  };

  const handleToggleCategoryPin = (category: string) => {
    setPinCategories((prev) =>
      prev.includes(category)
        ? prev.filter((c) => c !== category)
        : [...prev, category]
    );
    fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "category",
        category,
        field: "pin_protected",
      }),
    }).catch(() => {});
  };

  const handlePairDevice = async (code: string, deviceName: string) => {
    const res = await fetch("/api/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, deviceName }),
    });
    if (res.ok) {
      const data = (await res.json()) as { bootstrap?: BootstrapResponse };
      if (data.bootstrap) applyBootstrap(data.bootstrap);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setDevices((prev) => prev.filter((d) => d.id !== deviceId));
    try {
      const res = await fetch(`/api/devices?id=${encodeURIComponent(deviceId)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { bootstrap?: BootstrapResponse };
      if (res.ok && data.bootstrap) applyBootstrap(data.bootstrap);
    } catch {
      // ignore
    }
  };

  const changeSection = (next: NavSection) => {
    setSection(next);
    window.scrollTo({ top: 0 });
  };

  const fullBleed = section === "home" || section === "movies" || section === "series";

  if (authState === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas">
        <div className="flex items-center text-3xl font-black tracking-[-0.04em] text-white">
          lumina<span className="ml-0.5 h-2.5 w-2.5 rounded-full bg-lamp" />
        </div>
        <Loader2 className="h-6 w-6 animate-spin text-muted" />
      </div>
    );
  }

  if (authState === "guest") {
    return (
      <AuthScreen
        defaultTvMode={tvMode}
        onAuthenticated={(data) => applyBootstrap(data as BootstrapResponse)}
      />
    );
  }

  return (
    <div className="min-h-screen">
      <SidebarNav
        activeSection={section}
        onChangeSection={changeSection}
        tvMode={tvMode}
        onToggleTvMode={() => setTvMode((t) => !t)}
        userName={currentUser?.name}
        isAdmin={currentUser?.role === "admin"}
        allowUserPlaylists={allowUserPlaylists}
        onLogout={() => void handleLogout()}
      />

      <div className="pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
        <main
          className={
            fullBleed ? "" : "px-[var(--gutter)] pt-[calc(var(--header-h)+1.5rem)] pb-12"
          }
        >
          {section === "home" && (
            <HomeView
              channels={visibleChannels}
              vodItems={vodItems}
              myListIds={myListIds}
              covered={Boolean(selectedVodDetail || activePlayback)}
              onToggleMyList={handleToggleMyList}
              onPlayChannel={handlePlayChannel}
              onPlayVod={(item) => handlePlayVod(item)}
              onSelectVodDetail={setSelectedVodDetail}
              onGoToLiveTv={() => changeSection("live")}
            />
          )}

          {section === "live" && (
            <LiveTvView
              channels={visibleChannels}
              totalChannelsInDb={totals.channels}
              categorySummary={categorySummary}
              hiddenCategories={hiddenCategories}
              favoriteChannelIds={favoriteChannelIds}
              onToggleFavorite={handleToggleFavoriteChannel}
              onOpenFullscreenPlayer={handlePlayChannel}
              covered={Boolean(activePlayback)}
            />
          )}

          {section === "movies" && (
            <CatalogView
              mode="movie"
              items={vodItems}
              totalVodInDb={totals.vod}
              myListIds={myListIds}
              onSelectDetail={setSelectedVodDetail}
              onPlayVod={(item) => handlePlayVod(item)}
            />
          )}

          {section === "series" && (
            <CatalogView
              mode="series"
              items={vodItems}
              totalVodInDb={totals.vod}
              myListIds={myListIds}
              onSelectDetail={setSelectedVodDetail}
              onPlayVod={(item) => handlePlayVod(item)}
            />
          )}

          {section === "search" && (
            <SearchView
              channels={visibleChannels}
              vodItems={vodItems}
              totalInDb={totals.channels + totals.vod}
              onPlayChannel={handlePlayChannel}
              onSelectVodDetail={setSelectedVodDetail}
            />
          )}

          {section === "admin" && (
            <AdminPanelView
              canManageOwnPlaylists={
                currentUser?.role === "admin" || allowUserPlaylists
              }
              playlists={playlists}
              channels={channels}
              categorySummary={categorySummary}
              epgStats={totals.epg}
              hiddenCategories={hiddenCategories}
              pinCategories={pinCategories}
              devices={devices}
              onImportPlaylist={handleImportPlaylist}
              onSyncPlaylist={handleSyncPlaylist}
              onSyncEpg={handleSyncEpg}
              onRemovePlaylist={handleRemovePlaylist}
              onToggleCategoryVisibility={handleToggleCategoryVisibility}
              onToggleCategoryPin={handleToggleCategoryPin}
              onPairDevice={handlePairDevice}
              onRevokeDevice={handleRevokeDevice}
            />
          )}
        </main>

        <footer className="px-[var(--gutter)] py-8 text-sm text-muted">
          Imagens de demonstração: Blender Foundation (CC BY 3.0) e Unsplash.
        </footer>
      </div>

      {/* Barra discreta de atalhos do Controle Remoto quando Modo TV está ativo */}
      {tvMode && !activePlayback && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-40 hidden -translate-x-1/2 items-center gap-5 rounded-full border border-line bg-surface/95 px-5 py-2 text-xs font-medium text-soft shadow-[0_12px_36px_rgb(0_0_0/0.7)] md:flex">
          <span>
            <strong className="text-white">↑ ↓ ← →</strong> Navegar
          </span>
          <span>
            <strong className="text-white">Enter / OK</strong> Selecionar
          </span>
          <span>
            <strong className="text-white">ESC / Backspace</strong> Voltar
          </span>
          <span>
            <strong className="text-lamp">C</strong> Zapping no Player
          </span>
        </div>
      )}

      {/* Modal de Detalhes de Filmes / Séries */}
      <VodDetailModal
        item={selectedVodDetail}
        isInMyList={
          selectedVodDetail ? myListIds.includes(selectedVodDetail.id) : false
        }
        onClose={() => setSelectedVodDetail(null)}
        onToggleMyList={handleToggleMyList}
        onPlayVod={handlePlayVod}
      />

      {/* Player Imersivo Full-Screen */}
      <VideoPlayerModal
        playback={activePlayback}
        channels={visibleChannels}
        onClose={() => setActivePlayback(null)}
        onSwitchChannel={handlePlayChannel}
        onProgressSave={handleProgressSave}
      />
    </div>
  );
}
