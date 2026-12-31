"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  Database,
  FileUp,
  Globe,
  KeyRound,
  ListVideo,
  Loader2,
  Monitor,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Tv,
  UserPlus,
  Users,
  X,
} from "lucide-react";

interface AdminMetrics {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  activeSessions: number;
  totalPlaylists: number;
  totalChannels: number;
  totalVod: number;
  totalDevices: number;
  epg: { totalPrograms: number; distinctChannels: number };
  dbSizeKb: number;
}

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "user";
  status: "active" | "suspended";
  maxDevices: number;
  expiresAt: number | null;
  createdAt: number;
  isDemo: boolean;
  playlistCount: number;
  channelCount: number;
  deviceCount: number;
  activeSessionCount: number;
}

interface AdminSession {
  token: string;
  tokenPrefix: string;
  userId: string;
  userName: string;
  userEmail: string;
  deviceLabel: string;
  createdAt: number;
  expiresAt: number;
}

interface AdminGlobalDevice {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  name: string;
  platform: "android_tv" | "android_mobile" | "web";
  model: string;
  lastActive: string;
  status: "online" | "idle";
  ipMasked: string;
}

interface GlobalPlaylistItem {
  id: string;
  name: string;
  type: string;
  sourceLabel: string;
  channelCount: number;
  vodCount: number;
  lastSyncedAt: string;
  accountInfo?: string;
}

interface PlatformSettings {
  allowUserPlaylists: boolean;
  dailySyncEnabled: boolean;
  dailySyncHour: string;
  lastDailySyncAt: string;
}

interface OverviewPayload {
  admin?: { id: string; name: string; email: string };
  metrics: AdminMetrics;
  users: AdminUser[];
  sessions: AdminSession[];
  globalDevices: AdminGlobalDevice[];
  globalPlaylists?: GlobalPlaylistItem[];
  settings?: PlatformSettings;
}

function formatDate(ts: number) {
  return new Date(ts).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function PlatformAdminPage() {
  const [loading, setLoading] = useState(true);
  const [deniedMsg, setDeniedMsg] = useState<string | null>(null);
  const [data, setData] = useState<OverviewPayload | null>(null);

  const [tab, setTab] = useState<"users" | "catalog" | "create" | "sessions">("users");

  // Catálogo Global & Sync Diário state
  const [gMode, setGMode] = useState<"m3u_file" | "m3u_url" | "m3u_text" | "xtream">(
    "m3u_file"
  );
  const [gName, setGName] = useState("");
  const [gFile, setGFile] = useState<File | null>(null);
  const [gUrl, setGUrl] = useState("");
  const [gText, setGText] = useState("");
  const [gEpg, setGEpg] = useState("");
  const [gHost, setGHost] = useState("");
  const [gUser, setGUser] = useState("");
  const [gPass, setGPass] = useState("");
  const [gBusy, setGBusy] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [healthJob, setHealthJob] = useState<{
    running: boolean;
    total: number;
    processed: number;
    online: number;
    removed: number;
    message: string;
  } | null>(null);
  const pruningOffline = Boolean(healthJob?.running);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "active" | "suspended" | "admin">(
    "all"
  );
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // Form criar novo usuário
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"user" | "admin">("user");
  const [newMaxDevices, setNewMaxDevices] = useState(3);
  const [newExpiresDays, setNewExpiresDays] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Modal editar usuário
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<"user" | "admin">("user");
  const [editMaxDevices, setEditMaxDevices] = useState(5);
  const [editExpiresDays, setEditExpiresDays] = useState("");
  const [editClearExpiration, setEditClearExpiration] = useState(false);
  const [editNewPassword, setEditNewPassword] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setDeniedMsg(null);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        const err = (await res.json()) as { error?: string };
        setDeniedMsg(err.error || "Acesso restrito a administradores.");
        setData(null);
        return;
      }
      if (!res.ok) throw new Error("Falha ao carregar painel");
      const json = (await res.json()) as OverviewPayload;
      setData(json);
    } catch {
      setDeniedMsg("Não foi possível carregar o painel da plataforma.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    fetch("/api/admin/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.healthJob?.running) setHealthJob(d.healthJob);
      })
      .catch(() => {});
  }, [loadOverview]);

  // Polling ao vivo do progresso da verificação em segundo plano
  useEffect(() => {
    if (!healthJob?.running) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/admin/catalog", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          healthJob?: {
            running: boolean;
            total: number;
            processed: number;
            online: number;
            removed: number;
            message: string;
          };
        };
        if (json.healthJob) {
          setHealthJob(json.healthJob);
          if (!json.healthJob.running) {
            setFeedback({ type: "ok", msg: json.healthJob.message });
            void loadOverview();
          }
        }
      } catch {
        // tenta no próximo ciclo
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [healthJob?.running, loadOverview]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      const matchesFilter =
        roleFilter === "all"
          ? true
          : roleFilter === "admin"
            ? u.role === "admin"
            : u.status === roleFilter;
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [data, search, roleFilter]);

  const openEditModal = (u: AdminUser) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditMaxDevices(u.maxDevices);
    setEditExpiresDays("");
    setEditClearExpiration(false);
    setEditNewPassword("");
  };

  const handleToggleSuspend = async (u: AdminUser) => {
    setBusyId(u.id);
    setFeedback(null);
    try {
      const nextStatus = u.status === "active" ? "suspended" : "active";
      const res = await fetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao alterar status." });
        return;
      }
      if (json.overview) setData((prev) => ({ ...prev, ...json.overview! }));
      setFeedback({
        type: "ok",
        msg:
          nextStatus === "suspended"
            ? `Conta ${u.email} suspensa e sessões derrubadas imediatamente.`
            : `Conta ${u.email} reativada com sucesso.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (u: AdminUser) => {
    if (!window.confirm(`Excluir permanentemente ${u.email} e todas as suas listas?`)) {
      return;
    }
    setBusyId(u.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(u.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao excluir usuário." });
        return;
      }
      if (json.overview) setData((prev) => ({ ...prev, ...json.overview! }));
      setFeedback({ type: "ok", msg: json.message || "Usuário removido." });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const days = newExpiresDays.trim() ? Number(newExpiresDays) : null;
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
          maxDevices: newMaxDevices,
          expiresDays: days && Number.isFinite(days) ? days : null,
        }),
      });
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao criar usuário." });
        return;
      }
      if (json.overview) setData((prev) => ({ ...prev, ...json.overview! }));
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("user");
      setNewMaxDevices(3);
      setNewExpiresDays("");
      setTab("users");
      setFeedback({ type: "ok", msg: json.message || "Usuário criado!" });
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    if (!editingUser) return;
    e.preventDefault();
    setSavingEdit(true);
    setFeedback(null);
    try {
      const days = editExpiresDays.trim() ? Number(editExpiresDays) : undefined;
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(editingUser.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName,
            role: editRole,
            maxDevices: editMaxDevices,
            expiresDays: days && Number.isFinite(days) ? days : undefined,
            clearExpiration: editClearExpiration,
            newPassword: editNewPassword.trim() || undefined,
          }),
        }
      );
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao salvar alterações." });
        return;
      }
      if (json.overview) setData((prev) => ({ ...prev, ...json.overview! }));
      setEditingUser(null);
      setFeedback({ type: "ok", msg: json.message || "Usuário atualizado!" });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRevokeSession = async (token: string) => {
    setBusyId(token);
    try {
      const res = await fetch(
        `/api/admin/sessions?token=${encodeURIComponent(token)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as {
        message?: string;
        overview?: OverviewPayload;
      };
      if (res.ok && json.overview) {
        setData((prev) => ({ ...prev, ...json.overview! }));
        setFeedback({ type: "ok", msg: json.message || "Sessão encerrada." });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setBusyId(deviceId);
    try {
      const res = await fetch(
        `/api/admin/sessions?deviceId=${encodeURIComponent(deviceId)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as {
        message?: string;
        overview?: OverviewPayload;
      };
      if (res.ok && json.overview) {
        setData((prev) => ({ ...prev, ...json.overview! }));
        setFeedback({ type: "ok", msg: json.message || "Dispositivo desconectado." });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateSettings = async (patch: Partial<PlatformSettings>) => {
    setFeedback(null);
    const res = await fetch("/api/admin/catalog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "settings", ...patch }),
    });
    const json = (await res.json()) as {
      message?: string;
      error?: string;
      overview?: OverviewPayload;
    };
    if (res.ok && json.overview) {
      setData((prev) => ({ ...prev, ...json.overview! }));
      setFeedback({ type: "ok", msg: json.message || "Configuração salva!" });
    } else {
      setFeedback({ type: "err", msg: json.error || "Erro ao salvar." });
    }
  };

  const handlePruneOffline = async (playlistId?: string, includeVod = false) => {
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "prune_offline",
          playlistId,
          includeVod,
        }),
      });
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        healthJob?: {
          running: boolean;
          total: number;
          processed: number;
          online: number;
          removed: number;
          message: string;
        };
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao iniciar verificação." });
        return;
      }
      if (json.healthJob) {
        setHealthJob(json.healthJob);
        if (!json.healthJob.running) {
          setFeedback({ type: "ok", msg: json.healthJob.message });
          void loadOverview();
        }
      }
    } catch {
      setFeedback({ type: "err", msg: "Erro ao comunicar com o servidor." });
    }
  };

  const handleStopPrune = async () => {
    const res = await fetch("/api/admin/catalog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "prune_stop" }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        healthJob?: {
          running: boolean;
          total: number;
          processed: number;
          online: number;
          removed: number;
          message: string;
        };
      };
      if (json.healthJob) setHealthJob(json.healthJob);
    }
  };

  const handleRunDailySyncNow = async () => {
    setSyncingAll(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_all" }),
      });
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (res.ok && json.overview) {
        setData((prev) => ({ ...prev, ...json.overview! }));
        setFeedback({ type: "ok", msg: json.message || "Sincronização concluída!" });
      } else {
        setFeedback({ type: "err", msg: json.error || "Erro na sincronização." });
      }
    } finally {
      setSyncingAll(false);
    }
  };

  const handleImportGlobalSource = async (e: React.FormEvent) => {
    e.preventDefault();
    setGBusy(true);
    setFeedback(null);
    try {
      let res: Response;
      if (gMode === "m3u_file") {
        if (!gFile) {
          setFeedback({
            type: "err",
            msg: "Escolha um arquivo .m3u ou .m3u8 do seu computador primeiro.",
          });
          return;
        }
        const form = new FormData();
        form.append("file", gFile);
        if (gName.trim()) form.append("name", gName.trim());
        if (gEpg.trim()) form.append("epgUrl", gEpg.trim());
        res = await fetch("/api/admin/catalog", {
          method: "POST",
          body: form,
        });
      } else {
        res = await fetch("/api/admin/catalog", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "import_global",
            mode: gMode,
            name: gName.trim() || undefined,
            m3uUrl: gMode === "m3u_url" ? gUrl : undefined,
            m3uContent: gMode === "m3u_text" ? gText : undefined,
            epgUrl: gEpg.trim() || undefined,
            xtreamHost: gMode === "xtream" ? gHost : undefined,
            xtreamUser: gMode === "xtream" ? gUser : undefined,
            xtreamPass: gMode === "xtream" ? gPass : undefined,
          }),
        });
      }
      const json = (await res.json()) as {
        message?: string;
        error?: string;
        overview?: OverviewPayload;
      };
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error || "Erro ao publicar fonte global." });
        return;
      }
      if (json.overview) setData((prev) => ({ ...prev, ...json.overview! }));
      setGName("");
      setGFile(null);
      setGUrl("");
      setGText("");
      setGEpg("");
      setGHost("");
      setGUser("");
      setGPass("");
      setFeedback({ type: "ok", msg: json.message || "Catálogo global publicado!" });
    } finally {
      setGBusy(false);
    }
  };

  const handleDeleteGlobalSource = async (playlistId: string) => {
    setBusyId(playlistId);
    try {
      const res = await fetch(
        `/api/admin/catalog?playlistId=${encodeURIComponent(playlistId)}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as {
        message?: string;
        overview?: OverviewPayload;
      };
      if (res.ok && json.overview) {
        setData((prev) => ({ ...prev, ...json.overview! }));
        setFeedback({ type: "ok", msg: json.message || "Fonte global removida." });
      }
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas">
        <div className="flex items-center text-3xl font-black tracking-[-0.04em] text-white">
          lumina<span className="ml-0.5 h-2.5 w-2.5 rounded-full bg-lamp" />
        </div>
        <Loader2 className="h-6 w-6 animate-spin text-muted" />
      </div>
    );
  }

  if (deniedMsg || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 text-center">
          <ShieldAlert className="mx-auto h-12 w-12 text-lamp" />
          <h1 className="mt-4 text-2xl font-bold text-white">Acesso restrito</h1>
          <p className="mt-2 text-sm leading-relaxed text-soft">
            {deniedMsg || "Apenas contas com permissão de Administrador podem abrir este painel."}
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-bold text-black hover:bg-white/85"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Lumina TV
          </Link>
        </div>
      </div>
    );
  }

  const m = data.metrics;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Topbar Master Admin */}
      <header className="sticky top-0 z-30 flex h-[var(--header-h)] items-center justify-between border-b border-line bg-canvas/95 px-[var(--gutter)] backdrop-blur-md">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-raised px-4 text-sm font-semibold text-white transition hover:bg-line"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Player
          </Link>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="text-xl font-black tracking-[-0.04em] text-white">
              lumina<span className="ml-0.5 inline-block h-2 w-2 rounded-full bg-lamp" />
            </span>
            <span className="rounded-full bg-lamp/15 px-2.5 py-0.5 text-xs font-bold text-lamp">
              ADMIN DA PLATAFORMA
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {data.admin && (
            <span className="hidden text-sm text-muted md:inline">
              {data.admin.email}
            </span>
          )}
          <button
            onClick={() => void loadOverview()}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-raised px-4 text-sm font-semibold text-white hover:bg-line"
          >
            <RefreshCw className="h-4 w-4" />
            <span className="max-sm:sr-only">Atualizar</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-8 px-[var(--gutter)] py-8">
        {/* Título + Sub-navegação */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
              Painel Master da Plataforma
            </h1>
            <p className="mt-1 text-sm text-soft">
              Gerencie todas as contas, permissões, bloqueios instantâneos, limites de telas e sessões ativas.
            </p>
          </div>

          <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1">
            {[
              { id: "users", label: `Usuários (${m.totalUsers})` },
              {
                id: "catalog",
                label: `Catálogo & M3U8 (${data.globalPlaylists?.length ?? 0})`,
              },
              { id: "create", label: "+ Novo Usuário" },
              {
                id: "sessions",
                label: `Sessões & TVs (${m.activeSessions})`,
              },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() =>
                  setTab(item.id as "users" | "catalog" | "create" | "sessions")
                }
                className={`h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition ${
                  tab === item.id
                    ? "bg-white text-black"
                    : "text-soft hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* KPIs Globais */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Usuários</span>
              <Users className="h-4 w-4 text-lamp" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {m.totalUsers}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {m.activeUsers} ativos · {m.suspendedUsers} bloq.
            </p>
          </div>

          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Sessões Online</span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {m.activeSessions}
            </p>
            <p className="mt-0.5 text-xs text-muted">Tokens ativos agora</p>
          </div>

          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Listas M3U/Xtream</span>
              <ListVideo className="h-4 w-4 text-soft" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {m.totalPlaylists}
            </p>
            <p className="mt-0.5 text-xs text-muted">Na plataforma</p>
          </div>

          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Canais & VOD</span>
              <Tv className="h-4 w-4 text-soft" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {(m.totalChannels + m.totalVod).toLocaleString("pt-BR")}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {m.totalChannels} TV · {m.totalVod} VOD
            </p>
          </div>

          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Dispositivos</span>
              <Monitor className="h-4 w-4 text-soft" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {m.totalDevices}
            </p>
            <p className="mt-0.5 text-xs text-muted">TVs, celulares e web</p>
          </div>

          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Banco & EPG</span>
              <Database className="h-4 w-4 text-lamp" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-white">
              {m.dbSizeKb} KB
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {m.epg.totalPrograms} progr. XMLTV
            </p>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.type === "ok"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                : "border-amber-500/35 bg-amber-500/10 text-amber-200"
            }`}
          >
            {feedback.msg}
          </div>
        )}

        {/* ABA 1: GESTÃO DE USUÁRIOS */}
        {tab === "users" && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome ou e-mail..."
                  className="h-11 w-full rounded-full bg-raised pl-11 pr-4 text-sm text-white caret-lamp placeholder:text-muted focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: "all", label: "Todos" },
                  { id: "active", label: "Ativos" },
                  { id: "suspended", label: "Suspensos" },
                  { id: "admin", label: "Admins" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() =>
                      setRoleFilter(f.id as "all" | "active" | "suspended" | "admin")
                    }
                    className={`h-10 rounded-full px-4 text-xs font-semibold transition ${
                      roleFilter === f.id
                        ? "bg-white text-black"
                        : "bg-raised text-soft hover:bg-line hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredUsers.map((u) => {
                const isExpired = Boolean(u.expiresAt && u.expiresAt <= Date.now());
                const isSuspended = u.status !== "active" || isExpired;

                return (
                  <div
                    key={u.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl bg-surface p-5 lg:flex-row lg:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-white">{u.name}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            u.role === "admin"
                              ? "bg-lamp/20 text-lamp"
                              : "bg-raised text-soft"
                          }`}
                        >
                          {u.role === "admin" ? "ADMIN" : "USUÁRIO"}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            isSuspended
                              ? "bg-red-500/15 text-red-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {isExpired
                            ? "Expirado"
                            : u.status === "suspended"
                              ? "Suspenso"
                              : "Ativo"}
                        </span>
                      </div>

                      <p className="text-sm text-soft">{u.email}</p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                        <span>
                          <strong className="text-white">{u.playlistCount}</strong> listas
                        </span>
                        <span>
                          <strong className="text-white">{u.channelCount}</strong> canais
                        </span>
                        <span>
                          <strong className="text-white">{u.deviceCount}</strong>/{u.maxDevices}{" "}
                          telas
                        </span>
                        <span>
                          <strong className="text-emerald-300">
                            {u.activeSessionCount}
                          </strong>{" "}
                          sessões online
                        </span>
                        <span>Cadastro: {formatDate(u.createdAt)}</span>
                        {u.expiresAt && (
                          <span className="inline-flex items-center gap-1 text-lamp">
                            <CalendarClock className="h-3.5 w-3.5" />
                            Validade: {formatDate(u.expiresAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => openEditModal(u)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-raised px-3.5 text-xs font-semibold text-white hover:bg-line"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>

                      {u.id !== data.admin?.id && (
                        <button
                          disabled={busyId === u.id}
                          onClick={() => void handleToggleSuspend(u)}
                          className={`inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
                            u.status === "active"
                              ? "bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                              : "bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                          }`}
                        >
                          {u.status === "active" ? (
                            <>
                              <Ban className="h-3.5 w-3.5" /> Bloquear
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Reativar
                            </>
                          )}
                        </button>
                      )}

                      {!u.isDemo && u.id !== data.admin?.id && (
                        <button
                          disabled={busyId === u.id}
                          onClick={() => void handleDeleteUser(u)}
                          aria-label={`Excluir ${u.email}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-raised text-muted hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredUsers.length === 0 && (
                <div className="rounded-2xl bg-surface py-16 text-center text-sm text-muted">
                  Nenhum usuário encontrado com esses filtros.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 1.5: CATÁLOGO GLOBAL & ATUALIZAÇÃO DIÁRIA */}
        {tab === "catalog" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Configurações de Distribuição & Sync Diário */}
            <div className="space-y-4 lg:col-span-12">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex items-center justify-between gap-4 rounded-2xl bg-surface p-5">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Modo Catálogo Pronto (estilo streaming)
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {data.settings?.allowUserPlaylists
                        ? "Usuários comuns PODEM importar suas próprias listas M3U/Xtream."
                        : "Ativo! Usuários comuns entram direto com canais, filmes e séries prontos — sem tela de importar lista."}
                    </p>
                  </div>
                  <button
                    onClick={() =>
                      void handleUpdateSettings({
                        allowUserPlaylists: !data.settings?.allowUserPlaylists,
                      })
                    }
                    className={`h-11 shrink-0 rounded-full px-4 text-xs font-bold transition ${
                      !data.settings?.allowUserPlaylists
                        ? "bg-lamp text-black"
                        : "bg-raised text-soft hover:bg-line"
                    }`}
                  >
                    {!data.settings?.allowUserPlaylists ? "Catálogo Pronto ON" : "Listas Abertas"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface p-5">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Atualização Diária Automática (24h)
                    </h3>
                    <p className="mt-1 text-xs text-muted">
                      {data.settings?.lastDailySyncAt
                        ? `Último sync global: ${new Date(
                            data.settings.lastDailySyncAt
                          ).toLocaleString("pt-BR")}`
                        : "Ressincroniza fontes globais remotas e EPG automaticamente todo dia."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        void handleUpdateSettings({
                          dailySyncEnabled: !data.settings?.dailySyncEnabled,
                        })
                      }
                      className={`h-11 rounded-full px-3.5 text-xs font-bold transition ${
                        data.settings?.dailySyncEnabled
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-raised text-muted"
                      }`}
                    >
                      {data.settings?.dailySyncEnabled ? "Auto 24h ON" : "Auto OFF"}
                    </button>
                    <button
                      disabled={syncingAll}
                      onClick={() => void handleRunDailySyncNow()}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-xs font-bold text-black hover:bg-white/85 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${syncingAll ? "animate-spin" : ""}`}
                      />
                      Atualizar Agora
                    </button>
                  </div>
                </div>

                <div className="space-y-4 rounded-2xl border border-lamp/35 bg-surface p-5 md:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-white">
                        Verificador Automático — Remover Canais & VOD que Não Pegam
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-soft">
                        Roda em segundo plano no servidor em lotes de 60 e salva o progresso em tempo real no SQLite. Use <strong>Só Canais ao Vivo</strong> para limpar rápido em ~1 min.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {pruningOffline ? (
                        <button
                          onClick={() => void handleStopPrune()}
                          className="inline-flex h-11 items-center gap-2 rounded-lg bg-red-500/20 px-4 text-sm font-bold text-red-200 hover:bg-red-500/30"
                        >
                          <Ban className="h-4 w-4" />
                          Parar verificação
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => void handlePruneOffline(undefined, false)}
                            className="inline-flex h-11 items-center gap-2 rounded-lg bg-lamp px-4 text-sm font-bold text-black hover:bg-lamp/90"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Limpar Só Canais ao Vivo (Rápido)
                          </button>
                          <button
                            onClick={() => void handlePruneOffline(undefined, true)}
                            className="inline-flex h-11 items-center gap-2 rounded-lg bg-raised px-4 text-sm font-semibold text-white hover:bg-line"
                          >
                            Limpar Tudo (TV + VOD)
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {healthJob && (healthJob.running || healthJob.total > 0) && (
                    <div className="rounded-xl bg-canvas p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">
                          {healthJob.running && (
                            <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-lamp" />
                          )}
                          {healthJob.message}
                        </span>
                        <span className="font-mono font-bold text-lamp">
                          {healthJob.total > 0
                            ? `${Math.round((healthJob.processed / healthJob.total) * 100)}%`
                            : "0%"}
                        </span>
                      </div>
                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-raised">
                        <div
                          className="h-full rounded-full bg-lamp transition-all duration-300"
                          style={{
                            width:
                              healthJob.total > 0
                                ? `${Math.min(
                                    100,
                                    Math.round((healthJob.processed / healthJob.total) * 100)
                                  )}%`
                                : "0%",
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Publicar Fonte Global para todos os usuários */}
            <div className="rounded-2xl bg-surface p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-white">
                  Publicar Fonte no Catálogo Global
                </h2>
                <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-canvas p-1">
                  {[
                    { id: "m3u_file", label: "Arquivo .m3u8" },
                    { id: "m3u_url", label: "URL M3U8" },
                    { id: "xtream", label: "Xtream Codes" },
                    { id: "m3u_text", label: "Texto M3U" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setGMode(
                          item.id as "m3u_file" | "m3u_url" | "m3u_text" | "xtream"
                        )
                      }
                      className={`h-10 shrink-0 rounded-full px-3.5 text-xs font-semibold transition ${
                        gMode === item.id
                          ? "bg-raised text-white"
                          : "text-muted hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="mt-1.5 text-xs text-muted">
                Tudo que você publicar aqui aparece automaticamente pronto para <strong>todos os usuários</strong> da plataforma (TV ao vivo, Top 10 Filmes, Top 10 Séries e Coleções).
              </p>

              {/* Presets oficiais abertos (iptv-com / iptv-org) */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-soft">
                  Fontes abertas prontas:
                </span>
                {[
                  {
                    label: "iptv-com Brasil",
                    name: "iptv-com · Brasil (Curado PT-BR)",
                    url: "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/brazil.m3u",
                  },
                  {
                    label: "iptv-com Mundo",
                    name: "iptv-com · Mundo (world.m3u)",
                    url: "https://raw.githubusercontent.com/iptv-com/iptv/main/lists/world.m3u",
                  },
                  {
                    label: "iptv-org Brasil",
                    name: "iptv-org · Brasil (br.m3u)",
                    url: "https://iptv-org.github.io/iptv/countries/br.m3u",
                  },
                  {
                    label: "iptv-org Português",
                    name: "iptv-org · Português (por.m3u)",
                    url: "https://iptv-org.github.io/iptv/languages/por.m3u",
                  },
                ].map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      setGMode("m3u_url");
                      setGName(preset.name);
                      setGUrl(preset.url);
                    }}
                    className="h-8 rounded-full bg-raised px-3 text-xs font-semibold text-lamp hover:bg-line"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleImportGlobalSource} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-soft">
                    Nome do pacote / fonte global
                  </label>
                  <input
                    type="text"
                    value={gName}
                    onChange={(e) => setGName(e.target.value)}
                    placeholder="Ex: Catálogo Oficial Canais Abertos & VOD"
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>

                {gMode === "m3u_file" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-soft">
                      Enviar arquivo .m3u ou .m3u8 do computador
                    </label>
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas px-4 py-8 text-center transition hover:border-white/50 hover:bg-raised/40">
                      <FileUp className="h-7 w-7 text-lamp" />
                      <span className="mt-2.5 text-sm font-semibold text-white">
                        {gFile
                          ? gFile.name
                          : "Clique para selecionar seu arquivo .m3u8 ou .m3u"}
                      </span>
                      <span className="mt-1 text-xs text-muted">
                        {gFile
                          ? `${(gFile.size / (1024 * 1024)).toFixed(2)} MB pronto para importar`
                          : "Suporta canais ao vivo e títulos VOD no mesmo arquivo"}
                      </span>
                      <input
                        type="file"
                        accept=".m3u,.m3u8,.txt"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] ?? null;
                          setGFile(picked);
                          if (picked && !gName) {
                            setGName(picked.name.replace(/\.(m3u8?|txt)$/i, ""));
                          }
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>
                )}

                {gMode === "m3u_url" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-soft">
                      URL M3U / M3U8 (atualizada diariamente pelo servidor)
                    </label>
                    <input
                      type="url"
                      required
                      value={gUrl}
                      onChange={(e) => setGUrl(e.target.value)}
                      placeholder="https://servidor.exemplo/lista.m3u8"
                      className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                )}

                {gMode === "m3u_text" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-soft">
                      Conteúdo M3U
                    </label>
                    <textarea
                      rows={5}
                      required
                      value={gText}
                      onChange={(e) => setGText(e.target.value)}
                      placeholder="#EXTM3U&#10;#EXTINF:-1 group-title=&quot;Cinema&quot;,Canal Exemplo&#10;https://..."
                      className="w-full rounded-xl border border-line bg-canvas p-3 font-mono text-xs text-white placeholder:text-muted focus:border-white focus:outline-none"
                    />
                  </div>
                )}

                {gMode === "xtream" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-soft">
                        Host Xtream
                      </label>
                      <input
                        type="text"
                        required
                        value={gHost}
                        onChange={(e) => setGHost(e.target.value)}
                        placeholder="http://servidor.exemplo:8080"
                        className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-soft">
                        Usuário
                      </label>
                      <input
                        type="text"
                        required
                        value={gUser}
                        onChange={(e) => setGUser(e.target.value)}
                        className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white focus:border-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-soft">
                        Senha
                      </label>
                      <input
                        type="password"
                        required
                        value={gPass}
                        onChange={(e) => setGPass(e.target.value)}
                        className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white focus:border-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-soft">
                    URL EPG XMLTV associada (opcional)
                  </label>
                  <input
                    type="url"
                    value={gEpg}
                    onChange={(e) => setGEpg(e.target.value)}
                    placeholder="https://epg.exemplo/guia.xml.gz"
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={gBusy}
                  className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-sm font-bold text-black hover:bg-white/85 disabled:opacity-60"
                >
                  {gBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ListVideo className="h-4 w-4" />
                  )}
                  Publicar para Todos os Usuários
                </button>
              </form>
            </div>

            {/* Fontes Globais Ativas */}
            <div className="rounded-2xl bg-surface p-6 lg:col-span-5">
              <h2 className="text-xl font-bold text-white">
                Fontes Globais Ativas ({data.globalPlaylists?.length ?? 0})
              </h2>
              <p className="mt-1 text-xs text-muted">
                Fontes compartilhadas automaticamente com todas as contas da plataforma.
              </p>

              <div className="mt-4 space-y-3">
                {(data.globalPlaylists ?? []).map((pl) => (
                  <div key={pl.id} className="rounded-xl bg-raised p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{pl.name}</p>
                        <p className="mt-0.5 truncate font-mono text-xs text-muted">
                          {pl.sourceLabel}
                        </p>
                        {pl.accountInfo && (
                          <p className="mt-1 text-xs text-lamp">{pl.accountInfo}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          disabled={pruningOffline}
                          onClick={() => void handlePruneOffline(pl.id)}
                          title="Testar links desta lista e remover os que não pegam"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface px-2.5 text-xs font-semibold text-lamp hover:bg-line disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Limpar
                        </button>
                        <button
                          disabled={busyId === pl.id}
                          onClick={() => void handleDeleteGlobalSource(pl.id)}
                          aria-label="Remover fonte global"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-xs text-muted">
                      <span>
                        <strong className="text-white">{pl.channelCount}</strong> canais ·{" "}
                        <strong className="text-white">{pl.vodCount}</strong> VOD
                      </span>
                      <span>{pl.lastSyncedAt}</span>
                    </div>
                  </div>
                ))}
                {(data.globalPlaylists ?? []).length === 0 && (
                  <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
                    Nenhuma fonte global extra publicada ainda (todos os usuários já recebem o catálogo aberto inicial).
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ABA 2: CRIAR NOVO USUÁRIO */}
        {tab === "create" && (
          <div className="max-w-2xl rounded-2xl bg-surface p-6 sm:p-8">
            <h2 className="text-xl font-bold text-white">Cadastrar novo usuário</h2>
            <p className="mt-1 text-sm text-muted">
              Crie contas de clientes ou novos administradores definindo limite de telas e validade de acesso.
            </p>

            <form onSubmit={handleCreateUser} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    Nome
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex: João Silva"
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="cliente@exemplo.com"
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    Senha inicial
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    Papel
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as "user" | "admin")}
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white focus:border-white focus:outline-none"
                  >
                    <option value="user">Usuário comum (Player + Minhas listas)</option>
                    <option value="admin">Administrador (Acesso total + /admin)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    Limite de telas / dispositivos
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={newMaxDevices}
                    onChange={(e) => setNewMaxDevices(Number(e.target.value) || 1)}
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-soft">
                    Validade em dias (vazio = sem expiração)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newExpiresDays}
                    onChange={(e) => setNewExpiresDays(e.target.value)}
                    placeholder="Ex: 30, 90 ou vazio"
                    className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white placeholder:text-muted focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-bold text-black hover:bg-white/85 disabled:opacity-60"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Criar conta
              </button>
            </form>
          </div>
        )}

        {/* ABA 3: SESSÕES E DISPOSITIVOS GLOBAIS */}
        {tab === "sessions" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl bg-surface p-6">
              <h2 className="text-xl font-bold text-white">
                Sessões Ativas Agora ({data.sessions.length})
              </h2>
              <p className="mt-1 text-xs text-muted">
                Encerre qualquer sessão (Web, APK Android ou Chromecast) em tempo real.
              </p>

              <div className="mt-4 space-y-2.5">
                {data.sessions.map((s) => (
                  <div
                    key={s.token}
                    className="flex items-center justify-between gap-3 rounded-xl bg-raised p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {s.userName}{" "}
                        <span className="font-normal text-muted">({s.userEmail})</span>
                      </p>
                      <p className="mt-0.5 text-xs text-soft">
                        {s.deviceLabel} · Token {s.tokenPrefix} · Expira em{" "}
                        {formatDate(s.expiresAt)}
                      </p>
                    </div>

                    <button
                      disabled={busyId === s.token}
                      onClick={() => void handleRevokeSession(s.token)}
                      className="h-10 shrink-0 rounded-lg border border-line px-3 text-xs font-semibold text-soft hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                    >
                      Derrubar
                    </button>
                  </div>
                ))}
                {data.sessions.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted">
                    Nenhuma sessão ativa no momento.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-surface p-6">
              <h2 className="text-xl font-bold text-white">
                Dispositivos Vinculados ({data.globalDevices.length})
              </h2>
              <p className="mt-1 text-xs text-muted">
                Todas as TVs, celulares e navegadores pareados em todas as contas.
              </p>

              <div className="mt-4 space-y-2.5">
                {data.globalDevices.map((d) => {
                  const Icon =
                    d.platform === "android_tv"
                      ? Tv
                      : d.platform === "android_mobile"
                        ? Smartphone
                        : Globe;
                  return (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-raised p-4"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-white">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">
                            {d.name}
                          </p>
                          <p className="truncate text-xs text-muted">
                            {d.userEmail} · {d.model}
                          </p>
                        </div>
                      </div>
                      <button
                        disabled={busyId === d.id}
                        onClick={() => void handleRevokeDevice(d.id)}
                        className="h-10 shrink-0 rounded-lg border border-line px-3 text-xs font-semibold text-soft hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
                      >
                        Remover
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL EDITAR USUÁRIO */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">Editar usuário</h2>
                <p className="text-xs text-muted">{editingUser.email}</p>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                aria-label="Fechar"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-raised text-white hover:bg-line"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-soft">Nome</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white focus:border-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-soft">Papel</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as "user" | "admin")}
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-white focus:border-white focus:outline-none"
                  >
                    <option value="user">Usuário</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-soft">
                    Limite de telas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={editMaxDevices}
                    onChange={(e) => setEditMaxDevices(Number(e.target.value) || 1)}
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-white focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-soft">
                  Renovar validade (+ dias a partir de hoje)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editExpiresDays}
                  onChange={(e) => {
                    setEditExpiresDays(e.target.value);
                    setEditClearExpiration(false);
                  }}
                  placeholder="Ex: 30 (deixe vazio para manter atual)"
                  className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                />
                {editingUser.expiresAt && (
                  <label className="mt-2 inline-flex items-center gap-2 text-xs text-soft">
                    <input
                      type="checkbox"
                      checked={editClearExpiration}
                      onChange={(e) => {
                        setEditClearExpiration(e.target.checked);
                        if (e.target.checked) setEditExpiresDays("");
                      }}
                    />
                    Remover data de expiração (acesso sem vencimento)
                  </label>
                )}
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1.5 text-sm font-medium text-soft">
                  <KeyRound className="h-3.5 w-3.5 text-lamp" />
                  Redefinir senha (opcional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  placeholder="Digite apenas se quiser trocar a senha"
                  className="h-11 w-full rounded-xl border border-line bg-canvas px-4 text-sm text-white placeholder:text-muted focus:border-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="h-11 rounded-lg bg-raised px-5 text-sm font-semibold text-white hover:bg-line"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-bold text-black hover:bg-white/85 disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
