"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Tv,
  Unlock,
} from "lucide-react";
import { LiveChannel, PairedDevice, PlaylistSource } from "@/types/iptv";
import { SAMPLE_M3U_TEXT } from "@/lib/m3uParser";

export interface ImportRequestPayload {
  mode: "m3u_text" | "m3u_url" | "xtream";
  name?: string;
  m3uContent?: string;
  m3uUrl?: string;
  epgUrl?: string;
  xtreamHost?: string;
  xtreamUser?: string;
  xtreamPass?: string;
}

export interface EpgSyncPayload {
  mode: "url" | "xml" | "demo";
  epgUrl?: string;
  xmlText?: string;
}

interface AdminPanelViewProps {
  canManageOwnPlaylists?: boolean;
  playlists: PlaylistSource[];
  channels: LiveChannel[];
  categorySummary: Array<{ name: string; count: number }>;
  epgStats: { totalPrograms: number; distinctChannels: number };
  hiddenCategories: string[];
  pinCategories: string[];
  devices: PairedDevice[];
  onImportPlaylist: (
    payload: ImportRequestPayload
  ) => Promise<{ ok: boolean; message: string }>;
  onSyncPlaylist: (playlistId: string) => Promise<{ ok: boolean; message: string }>;
  onSyncEpg: (payload: EpgSyncPayload) => Promise<{ ok: boolean; message: string }>;
  onRemovePlaylist: (playlistId: string) => Promise<void>;
  onToggleCategoryVisibility: (category: string) => void;
  onToggleCategoryPin: (category: string) => void;
  onPairDevice: (code: string, deviceName: string) => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
}

export function AdminPanelView({
  canManageOwnPlaylists = true,
  playlists,
  channels,
  categorySummary,
  epgStats,
  hiddenCategories,
  pinCategories,
  devices,
  onImportPlaylist,
  onSyncPlaylist,
  onSyncEpg,
  onRemovePlaylist,
  onToggleCategoryVisibility,
  onToggleCategoryPin,
  onPairDevice,
  onRevokeDevice,
}: AdminPanelViewProps) {
  const [activeTab, setActiveTab] = useState<
    "playlists" | "epg" | "categories" | "devices"
  >(canManageOwnPlaylists ? "playlists" : "devices");

  // EPG XMLTV state
  const [epgUrlInput, setEpgUrlInput] = useState("");
  const [epgBusy, setEpgBusy] = useState(false);
  const [epgFeedback, setEpgFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  // Import form state
  const [importMode, setImportMode] = useState<"m3u_text" | "m3u_url" | "xtream">("m3u_text");
  const [plName, setPlName] = useState("");
  const [m3uUrl, setM3uUrl] = useState("");
  const [m3uText, setM3uText] = useState("");
  const [epgUrl, setEpgUrl] = useState("");
  const [xtreamHost, setXtreamHost] = useState("");
  const [xtreamUser, setXtreamUser] = useState("");
  const [xtreamPass, setXtreamPass] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // TV pairing state
  const [pairCodeInput, setPairCodeInput] = useState("");
  const [pairDeviceName, setPairDeviceName] = useState("Chromecast Quarto");
  const [simulatedTvCode, setSimulatedTvCode] = useState<string>("849-210");
  const [pairingBusy, setPairingBusy] = useState(false);

  const allCategories = useMemo(() => {
    if (categorySummary.length > 0) return categorySummary;
    const map = new Map<string, number>();
    channels.forEach((ch) => {
      map.set(ch.category, (map.get(ch.category) ?? 0) + 1);
    });
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [categorySummary, channels]);

  const handleSyncEpgAction = async (payload: EpgSyncPayload) => {
    setEpgBusy(true);
    setEpgFeedback(null);
    try {
      const res = await onSyncEpg(payload);
      setEpgFeedback({ type: res.ok ? "ok" : "err", msg: res.message });
      if (res.ok && payload.mode === "url") setEpgUrlInput("");
    } finally {
      setEpgBusy(false);
    }
  };

  const handleXmlFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const xmlText = String(reader.result ?? "");
      if (xmlText.trim()) {
        void handleSyncEpgAction({ mode: "xml", xmlText });
      }
    };
    reader.readAsText(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      setM3uText(content);
      if (!plName) setPlName(file.name.replace(/\.(m3u8?|txt)$/i, ""));
      setFeedback({
        type: "ok",
        msg: `Arquivo "${file.name}" carregado. Clique em "Importar Lista" para salvar no banco.`,
      });
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const res = await onImportPlaylist({
        mode: importMode,
        name: plName.trim() || undefined,
        m3uContent: importMode === "m3u_text" ? m3uText : undefined,
        m3uUrl: importMode === "m3u_url" ? m3uUrl : undefined,
        epgUrl: epgUrl.trim() || undefined,
        xtreamHost: importMode === "xtream" ? xtreamHost : undefined,
        xtreamUser: importMode === "xtream" ? xtreamUser : undefined,
        xtreamPass: importMode === "xtream" ? xtreamPass : undefined,
      });

      setFeedback({ type: res.ok ? "ok" : "err", msg: res.message });
      if (res.ok) {
        setPlName("");
        setM3uText("");
        setM3uUrl("");
        setEpgUrl("");
        setXtreamHost("");
        setXtreamUser("");
        setXtreamPass("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResync = async (playlistId: string) => {
    setSyncingId(playlistId);
    setFeedback(null);
    try {
      const res = await onSyncPlaylist(playlistId);
      setFeedback({ type: res.ok ? "ok" : "err", msg: res.message });
    } finally {
      setSyncingId(null);
    }
  };

  const handleConfirmPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pairCodeInput.trim();
    if (cleaned.length < 6) return;
    setPairingBusy(true);
    try {
      await onPairDevice(cleaned, pairDeviceName.trim() || "Nova Android TV");
      setPairCodeInput("");
      const nextCode = `${Math.floor(100 + Math.random() * 900)}-${Math.floor(
        100 + Math.random() * 900
      )}`;
      setSimulatedTvCode(nextCode);
    } finally {
      setPairingBusy(false);
    }
  };

  return (
    <div className="space-y-7 pb-16">
      {/* Cabeçalho */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
            {canManageOwnPlaylists ? "Listas e dispositivos" : "Minha TV e preferências"}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-soft">
            {canManageOwnPlaylists
              ? "Importe URLs M3U/M3U8 ou servidores Xtream Codes direto pelo backend (sem bloqueio CORS), organize categorias e pareie sua TV — tudo salvo em SQLite."
              : "Seu catálogo de canais ao vivo, filmes e séries é atualizado automaticamente pela plataforma. Conecte sua TV/Chromecast ou organize suas categorias aqui."}
          </p>
        </div>

        {/* Sub-navegação */}
        <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1">
          {[
            ...(canManageOwnPlaylists
              ? [
                  { id: "playlists", label: "Listas M3U / Xtream" },
                  { id: "epg", label: "Guia EPG (XMLTV)" },
                ]
              : []),
            { id: "devices", label: "Parear TV & Devices" },
            { id: "categories", label: "Organizar Categorias" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() =>
                setActiveTab(
                  tab.id as "playlists" | "epg" | "categories" | "devices"
                )
              }
              className={`h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition ${
                activeTab === tab.id
                  ? "bg-white text-black"
                  : "text-soft hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ABA 1: LISTAS M3U / XTREAM */}
      {activeTab === "playlists" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Formulário de Importação */}
          <div className="rounded-2xl bg-surface p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-white">Importar Nova Lista</h2>
              <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-canvas p-1">
                {[
                  { id: "m3u_text", label: "Arquivo / Texto M3U" },
                  { id: "m3u_url", label: "URL M3U8" },
                  { id: "xtream", label: "Xtream Codes" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setImportMode(m.id as "m3u_text" | "m3u_url" | "xtream");
                      setFeedback(null);
                    }}
                    className={`h-11 shrink-0 rounded-full px-3.5 text-sm font-semibold transition ${
                      importMode === m.id
                        ? "bg-raised text-white"
                        : "text-muted hover:text-white"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleImportSubmit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-soft">
                  Nome da lista
                </label>
                <input
                  type="text"
                  value={plName}
                  onChange={(e) => setPlName(e.target.value)}
                  placeholder="Ex: Minha Lista Principal 4K"
                  className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                />
              </div>

              {importMode === "m3u_text" && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-sm font-medium text-soft">
                      Conteúdo M3U / M3U8
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPlName("Lista Aberta de Teste HLS");
                          setM3uText(SAMPLE_M3U_TEXT);
                          setFeedback({
                            type: "ok",
                            msg: "Exemplo M3U preenchido com streams públicos abertos! Clique em Importar Lista.",
                          });
                        }}
                        className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-4 text-sm font-semibold text-white hover:bg-line"
                      >
                        <Sparkles className="h-4 w-4 text-lamp" />
                        Preencher Exemplo Real
                      </button>

                      <label className="inline-flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-raised px-4 text-sm font-semibold text-white hover:bg-line">
                        <FileUp className="h-4 w-4" />
                        Enviar .m3u
                        <input
                          type="file"
                          accept=".m3u,.m3u8,.txt"
                          onChange={handleFileUpload}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  <textarea
                    rows={6}
                    value={m3uText}
                    onChange={(e) => setM3uText(e.target.value)}
                    placeholder={`#EXTM3U\n#EXTINF:-1 group-title="Cinema",Meu Canal HD\nhttps://exemplo.com/stream.m3u8`}
                    className="w-full rounded-xl border border-line bg-canvas p-3.5 font-mono text-xs text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </>
              )}

              {importMode === "m3u_url" && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    URL da lista M3U / M3U8 (baixada pelo servidor, sem bloqueio CORS)
                  </label>
                  <div className="relative">
                    <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="url"
                      value={m3uUrl}
                      onChange={(e) => setM3uUrl(e.target.value)}
                      placeholder="https://servidor.exemplo/get.php?type=m3u_plus..."
                      className="w-full rounded-xl border border-line bg-canvas py-2.5 pl-10 pr-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {importMode === "xtream" && (
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-sm font-medium text-soft">
                      Host / URL do servidor Xtream Codes
                    </label>
                    <input
                      type="text"
                      value={xtreamHost}
                      onChange={(e) => setXtreamHost(e.target.value)}
                      placeholder="http://servidor.exemplo:8080"
                      className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-soft">
                      Usuário
                    </label>
                    <input
                      type="text"
                      value={xtreamUser}
                      onChange={(e) => setXtreamUser(e.target.value)}
                      placeholder="usuario_iptv"
                      className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-soft">
                      Senha (armazenada com AES-256-GCM)
                    </label>
                    <input
                      type="password"
                      value={xtreamPass}
                      onChange={(e) => setXtreamPass(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-medium text-soft">
                  URL de guia EPG XMLTV (opcional)
                </label>
                <input
                  type="url"
                  value={epgUrl}
                  onChange={(e) => setEpgUrl(e.target.value)}
                  placeholder="https://epg.exemplo/guide.xml.gz"
                  className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                />
              </div>

              {feedback && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                    feedback.type === "ok"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {feedback.msg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-bold text-black transition-colors hover:bg-white/80 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Conectando e salvando...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Importar Lista e Salvar
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Listas Conectadas */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl bg-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-white">
                  Listas Ativas ({playlists.length})
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <Database className="h-3.5 w-3.5" />
                  SQLite local ativo
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {playlists.map((pl) => {
                  const canResync = pl.type === "m3u_url" || pl.type === "xtream";
                  const isSyncing = syncingId === pl.id;

                  return (
                    <div key={pl.id} className="rounded-xl bg-raised p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-white">
                              {pl.name}
                            </span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-xs font-semibold uppercase text-soft">
                              {pl.type === "xtream"
                                ? "Xtream"
                                : pl.type === "demo"
                                  ? "Demo"
                                  : "M3U"}
                            </span>
                          </div>
                          <p className="mt-1 truncate font-mono text-xs text-muted">
                            {pl.sourceLabel}
                          </p>
                          {pl.accountInfo && (
                            <p className="mt-1 text-xs font-medium text-lamp">
                              {pl.accountInfo}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {canResync && (
                            <button
                              onClick={() => handleResync(pl.id)}
                              disabled={isSyncing}
                              aria-label="Ressincronizar lista"
                              title="Atualizar canais do servidor"
                              className="flex h-11 w-11 items-center justify-center rounded-lg text-soft hover:bg-line hover:text-white disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
                              />
                            </button>
                          )}
                          {pl.type !== "demo" && (
                            <button
                              onClick={() => onRemovePlaylist(pl.id)}
                              aria-label="Remover lista"
                              className="flex h-11 w-11 items-center justify-center rounded-lg text-muted hover:bg-red-500/15 hover:text-red-300"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
                        <span>
                          <strong className="text-white">{pl.channelCount}</strong> canais ·{" "}
                          <strong className="text-white">{pl.vodCount}</strong> VOD
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          {pl.lastSyncedAt}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl bg-surface p-5">
              <div className="flex items-start gap-3">
                <Shield className="mt-0.5 h-5 w-5 shrink-0 text-lamp" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Proxy HLS Sem CORS + Credenciais Protegidas
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Streams externos que bloqueiam o navegador passam automaticamente pelo endpoint{" "}
                    <code className="text-soft">/api/proxy</code> com reescrita de manifestos{" "}
                    <code className="text-soft">.m3u8</code>. Senhas Xtream ficam criptografadas com AES-256-GCM no banco local.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 1.5: GUIA EPG XMLTV REAL */}
      {activeTab === "epg" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl bg-surface p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Sincronizar Guia de Programação (XMLTV)
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Suporta arquivos <code className="text-soft">.xml</code> e compactados{" "}
                  <code className="text-soft">.xml.gz</code>. O servidor indexa a janela atual (-4h a +36h) no SQLite e atualiza a aba TV ao Vivo em tempo real.
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (epgUrlInput.trim()) {
                  void handleSyncEpgAction({ mode: "url", epgUrl: epgUrlInput.trim() });
                }
              }}
              className="mt-5 space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-sm font-medium text-soft">
                  URL do arquivo XMLTV (.xml ou .xml.gz)
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    type="url"
                    value={epgUrlInput}
                    onChange={(e) => setEpgUrlInput(e.target.value)}
                    placeholder="https://epg.exemplo/brasil.xml.gz"
                    className="w-full rounded-xl border border-line bg-canvas py-2.5 pl-10 pr-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              {epgFeedback && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                    epgFeedback.type === "ok"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  {epgFeedback.msg}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={epgBusy || !epgUrlInput.trim()}
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-bold text-black transition-colors hover:bg-white/80 disabled:opacity-50"
                >
                  {epgBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Processando XMLTV...
                    </>
                  ) : (
                    <>
                      <CalendarClock className="h-4 w-4" />
                      Baixar & Indexar EPG
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={epgBusy}
                  onClick={() => void handleSyncEpgAction({ mode: "demo" })}
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-raised px-5 text-sm font-semibold text-white transition-colors hover:bg-line disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4 text-lamp" />
                  Testar EPG XMLTV Agora
                </button>

                <label className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-lg bg-raised px-5 text-sm font-semibold text-white transition-colors hover:bg-line">
                  <FileUp className="h-4 w-4" />
                  Enviar .xml
                  <input
                    type="file"
                    accept=".xml"
                    onChange={handleXmlFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl bg-surface p-6">
              <h2 className="text-xl font-bold text-white">Status do Guia EPG</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-raised p-4">
                  <p className="text-xs font-medium text-muted">Programas ativos</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-white">
                    {epgStats.totalPrograms.toLocaleString("pt-BR")}
                  </p>
                </div>
                <div className="rounded-xl bg-raised p-4">
                  <p className="text-xs font-medium text-muted">Canais mapeados</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-lamp">
                    {epgStats.distinctChannels.toLocaleString("pt-BR")}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-muted">
                O vínculo entre canal e guia acontece automaticamente pelo{" "}
                <code className="text-soft">tvg-id</code> da lista M3U ou{" "}
                <code className="text-soft">epg_channel_id</code> do Xtream Codes. Clique em{" "}
                <strong className="text-white">Testar EPG XMLTV Agora</strong> para ver a grade da TV ao Vivo atualizar com horários reais do seu relógio!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: CURADORIA DE CATEGORIAS */}
      {activeTab === "categories" && (
        <div className="rounded-2xl bg-surface p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-white">
                Curadoria de Categorias na TV
              </h2>
              <p className="text-sm text-muted">
                Oculte categorias indesejadas para deixar a navegação no Chromecast limpa. Suas escolhas ficam salvas no banco SQLite.
              </p>
            </div>
            <span className="text-sm font-medium text-soft">
              {allCategories.length - hiddenCategories.length} de {allCategories.length} visíveis
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {allCategories.map(({ name, count }) => {
              const isHidden = hiddenCategories.includes(name);
              const isPin = pinCategories.includes(name);

              return (
                <div
                  key={name}
                  className={`flex items-center justify-between rounded-xl border p-4 transition ${
                    isHidden
                      ? "border-line/50 bg-canvas/50 opacity-55"
                      : "border-line bg-raised"
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{name}</p>
                    <p className="text-xs text-muted">
                      {count} {count === 1 ? "canal" : "canais"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onToggleCategoryPin(name)}
                      title={isPin ? "Remover PIN parental" : "Proteger com PIN"}
                      aria-label={`${isPin ? "Remover PIN de" : "Proteger com PIN"} ${name}`}
                      className={`flex h-11 w-11 items-center justify-center rounded-lg border transition ${
                        isPin
                          ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                          : "border-line bg-surface text-muted hover:text-white"
                      }`}
                    >
                      {isPin ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                    </button>

                    <button
                      onClick={() => onToggleCategoryVisibility(name)}
                      title={isHidden ? "Mostrar na TV" : "Ocultar na TV"}
                      className={`inline-flex h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition ${
                        isHidden
                          ? "border-line bg-surface text-muted hover:text-white"
                          : "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {isHidden ? (
                        <>
                          <EyeOff className="h-4 w-4" /> Oculta
                        </>
                      ) : (
                        <>
                          <Eye className="h-4 w-4" /> Visível
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA 3: PAREAMENTO DE TV & DISPOSITIVOS */}
      {activeTab === "devices" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Simulador de Pareamento estilo YouTube / Netflix */}
          <div className="rounded-2xl bg-surface p-6 lg:col-span-6">
            <h2 className="text-xl font-bold text-white">
              Conectar Android TV / Chromecast
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Ao abrir o APK Lumina TV no Chromecast com Google TV, um código de 6 dígitos aparece na tela. Digite-o aqui para vincular e sincronizar suas listas.
            </p>

            <div className="mt-5 rounded-xl bg-canvas p-6 text-center">
              <span className="text-sm font-medium text-muted">
                Simulação · Tela da TV aguardando código
              </span>
              <div className="mt-2 font-mono text-4xl font-bold tracking-[0.2em] text-white sm:text-5xl">
                {simulatedTvCode}
              </div>
              <button
                type="button"
                onClick={() => setPairCodeInput(simulatedTvCode)}
                className="mt-3 h-11 text-sm font-semibold text-lamp hover:text-white"
              >
                Usar este código
              </button>
            </div>

            <form onSubmit={handleConfirmPairing} className="mt-5 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm text-soft">
                    Código exibido na TV
                  </label>
                  <input
                    type="text"
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value)}
                    placeholder="Ex: 849-210"
                    className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 font-mono text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm text-soft">
                    Apelido do dispositivo
                  </label>
                  <input
                    type="text"
                    value={pairDeviceName}
                    onChange={(e) => setPairDeviceName(e.target.value)}
                    placeholder="TV Sala / Chromecast"
                    className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={pairingBusy}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-bold text-black transition-colors hover:bg-white/80 disabled:opacity-60"
              >
                <Tv className="h-4 w-4" />
                Autorizar & Sincronizar TV
              </button>
            </form>
          </div>

          {/* Lista de Dispositivos Vinculados */}
          <div className="rounded-2xl bg-surface p-6 lg:col-span-6">
            <h2 className="text-xl font-bold text-white">
              Dispositivos Vinculados ({devices.length})
            </h2>
            <p className="mt-1 text-sm text-muted">
              TVs, celulares Android e navegadores salvos na sua conta.
            </p>

            <div className="mt-5 space-y-3">
              {devices.map((dev) => {
                const Icon =
                  dev.platform === "android_tv"
                    ? Tv
                    : dev.platform === "android_mobile"
                      ? Smartphone
                      : Globe;

                return (
                  <div
                    key={dev.id}
                    className="flex items-center justify-between gap-4 rounded-xl bg-raised p-4"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-white">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="text-sm font-semibold text-white">{dev.name}</p>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                              dev.status === "online"
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-white/10 text-soft"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                dev.status === "online" ? "bg-emerald-400" : "bg-muted"
                              }`}
                            />
                            {dev.lastActive}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          {dev.model} · IP {dev.ipMasked}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => onRevokeDevice(dev.id)}
                      className="h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-medium text-soft transition hover:border-red-500/35 hover:bg-red-500/15 hover:text-red-300"
                    >
                      Desconectar
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-xl border border-line bg-canvas/50 p-4 text-xs text-muted">
              <Monitor className="h-4 w-4 shrink-0 text-soft" />
              <span>
                Pronto para empacotamento{" "}
                <strong className="text-white">APK Android + Android TV (Leanback)</strong>{" "}
                via Capacitor consumindo esta mesma API.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
