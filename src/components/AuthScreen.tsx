"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, LogIn, RefreshCw, Sparkles, Tv, UserPlus } from "lucide-react";

interface AuthScreenProps {
  defaultTvMode?: boolean;
  onAuthenticated: (bootstrapData: unknown) => void;
}

export function AuthScreen({
  defaultTvMode = false,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register" | "tv">(
    defaultTvMode ? "tv" : "login"
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Estado real do pareamento de TV (6 dígitos + polling)
  const [pairCode, setPairCode] = useState<string>("");
  const [deviceToken, setDeviceToken] = useState<string>("");
  const [pairStatus, setPairStatus] = useState<string>("");

  const initTvPairing = useCallback(async () => {
    setPairStatus("Gerando código de pareamento...");
    setError("");
    try {
      const res = await fetch("/api/auth/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "init",
          deviceName: defaultTvMode ? "Chromecast / Android TV" : "Tela TV (Web)",
          platform: defaultTvMode ? "android_tv" : "web",
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        deviceToken?: string;
        error?: string;
      };
      if (!res.ok || !data.code || !data.deviceToken) {
        throw new Error(data.error || "Erro ao gerar código");
      }
      setPairCode(data.code);
      setDeviceToken(data.deviceToken);
      setPairStatus(
        "Aguardando aprovação... Abra sua conta no celular ou PC em Minhas listas → Parear TV e digite este código."
      );
    } catch {
      setPairStatus("Não foi possível gerar o código agora. Tente novamente.");
    }
  }, [defaultTvMode]);

  useEffect(() => {
    if (mode === "tv" && !pairCode) {
      void initTvPairing();
    }
  }, [mode, pairCode, initTvPairing]);

  // Polling automático a cada 2.5s enquanto aguarda aprovação na aba TV
  useEffect(() => {
    if (mode !== "tv" || !pairCode || !deviceToken) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/pair?code=${encodeURIComponent(
            pairCode
          )}&deviceToken=${encodeURIComponent(deviceToken)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          status: string;
          authenticated?: boolean;
          bootstrap?: unknown;
        };
        if (data.status === "paired" && data.authenticated && data.bootstrap) {
          clearInterval(timer);
          setPairStatus("TV autorizada! Sincronizando suas listas...");
          onAuthenticated(data.bootstrap);
        } else if (data.status === "expired") {
          setPairStatus("Código expirado. Gerando um novo...");
          void initTvPairing();
        }
      } catch {
        // tenta novamente no próximo ciclo
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [mode, pairCode, deviceToken, onAuthenticated, initTvPairing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "register" ? { name, email, password } : { email, password }
        ),
      });
      const data = (await res.json()) as {
        error?: string;
        bootstrap?: unknown;
      };
      if (!res.ok || !data.bootstrap) {
        setError(data.error || "Não foi possível autenticar.");
        return;
      }
      onAuthenticated(data.bootstrap);
    } catch {
      setError("Falha de conexão com o servidor.");
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = (await res.json()) as {
        error?: string;
        bootstrap?: unknown;
      };
      if (!res.ok || !data.bootstrap) {
        setError(data.error || "Não foi possível iniciar a conta demo.");
        return;
      }
      onAuthenticated(data.bootstrap);
    } catch {
      setError("Falha de conexão com o servidor.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4 py-12">
      {/* Brilho cinematográfico sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 h-[34rem] w-[48rem] -translate-x-1/2 rounded-full opacity-20 blur-[140px]"
        style={{ background: "radial-gradient(circle, #ffb52e, #e0252f 60%, transparent)" }}
      />

      <div className="relative w-full max-w-[30rem] rounded-2xl border border-line bg-surface p-7 shadow-[0_24px_80px_rgb(0_0_0/0.75)] sm:p-9">
        <div className="flex items-center justify-between">
          <div className="flex items-center text-[2rem] font-black tracking-[-0.04em] text-white">
            lumina<span className="ml-0.5 h-2.5 w-2.5 rounded-full bg-lamp" />
          </div>
          <span className="rounded-full bg-raised px-3 py-1 text-xs font-semibold text-soft">
            Web · Android · TV
          </span>
        </div>

        <p className="mt-2 text-sm leading-relaxed text-soft">
          Suas listas M3U, Xtream Codes, guia EPG e progresso sincronizados em todos os seus dispositivos.
        </p>

        {/* Seletor de modo */}
        <div className="mt-6 grid grid-cols-3 gap-1 rounded-full bg-canvas p-1">
          {[
            { id: "login", label: "Entrar" },
            { id: "register", label: "Criar conta" },
            { id: "tv", label: "Código TV" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id as "login" | "register" | "tv");
                setError("");
              }}
              className={`h-11 rounded-full text-sm font-semibold transition ${
                mode === tab.id ? "bg-white text-black" : "text-muted hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* MODO LOGIN / CADASTRO */}
        {mode !== "tv" ? (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-soft">
                  Seu nome
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Marcelo"
                  className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-medium text-soft">
                E-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
                className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-soft">
                Senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-base text-white caret-lamp placeholder:text-muted focus:border-white focus:outline-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-white text-base font-bold text-black transition-colors hover:bg-white/85 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : mode === "register" ? (
                <>
                  <UserPlus className="h-5 w-5" />
                  Criar minha conta
                </>
              ) : (
                <>
                  <LogIn className="h-5 w-5" />
                  Entrar
                </>
              )}
            </button>
          </form>
        ) : (
          /* MODO PAREAMENTO REAL DE TV (6 DÍGITOS) */
          <div className="mt-6 space-y-5 text-center">
            <div className="rounded-2xl bg-canvas p-6">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-lamp">
                <Tv className="h-4 w-4" />
                Pareamento de TV sem senha
              </div>
              <div className="mt-3 font-mono text-4xl font-extrabold tracking-[0.22em] text-white sm:text-5xl">
                {pairCode || "···-···"}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-soft">{pairStatus}</p>
            </div>

            <button
              type="button"
              onClick={() => void initTvPairing()}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-raised px-5 text-sm font-semibold text-white hover:bg-line"
            >
              <RefreshCw className="h-4 w-4" />
              Gerar novo código
            </button>
          </div>
        )}

        {/* Acesso rápido 1-clique Conta Demo */}
        <div className="mt-6 border-t border-line pt-5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDemoLogin()}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-raised text-sm font-semibold text-white transition-colors hover:bg-line disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-lamp" />
            Entrar direto com Conta Demo (1 clique)
          </button>
        </div>
      </div>
    </div>
  );
}
