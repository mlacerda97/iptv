"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Clapperboard,
  Film,
  Home,
  ListVideo,
  LogOut,
  Radio,
  Search,
  ShieldCheck,
  Tv,
} from "lucide-react";

export type NavSection = "home" | "live" | "movies" | "series" | "search" | "admin";

interface SidebarNavProps {
  activeSection: NavSection;
  onChangeSection: (section: NavSection) => void;
  tvMode: boolean;
  onToggleTvMode: () => void;
  userName?: string;
  isAdmin?: boolean;
  allowUserPlaylists?: boolean;
  onLogout?: () => void;
}

const MAIN_ITEMS: Array<{
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Início", shortLabel: "Início", icon: Home },
  { id: "live", label: "TV ao vivo", shortLabel: "Ao vivo", icon: Radio },
  { id: "movies", label: "Filmes", shortLabel: "Filmes", icon: Film },
  { id: "series", label: "Séries", shortLabel: "Séries", icon: Clapperboard },
];

const SEARCH_ITEM = { id: "search" as const, shortLabel: "Buscar", icon: Search };

/** Barra superior (web e TV) e barra inferior (celular). */
export function SidebarNav({
  activeSection,
  onChangeSection,
  tvMode,
  onToggleTvMode,
  userName,
  isAdmin = false,
  allowUserPlaylists = false,
  onLogout,
}: SidebarNavProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const iconButton = (active: boolean) =>
    `flex h-11 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors ${
      active ? "bg-white text-black" : "text-white hover:bg-white/15"
    }`;

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-40 flex h-[var(--header-h)] items-center gap-8 px-[var(--gutter)] transition-colors duration-300 ${
          scrolled ? "bg-canvas" : "bg-linear-to-b from-black/75 to-transparent"
        }`}
      >
        <button
          onClick={() => onChangeSection("home")}
          aria-label="Lumina TV, ir para o início"
          className="flex h-11 items-center rounded-md text-[1.625rem] font-black tracking-[-0.04em] text-white"
        >
          lumina<span className="ml-0.5 h-2 w-2 self-center rounded-full bg-lamp" />
        </button>

        <nav aria-label="Principal" className="hidden items-center gap-1 md:flex">
          {MAIN_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                data-tv-auto-tab="true"
                onClick={() => onChangeSection(item.id)}
                aria-current={active ? "page" : undefined}
                className={`h-11 whitespace-nowrap rounded-full px-3.5 text-[0.9375rem] transition-colors ${
                  active ? "font-bold text-white" : "font-medium text-soft hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => onChangeSection("search")}
            aria-label="Buscar"
            aria-current={activeSection === "search" ? "page" : undefined}
            className={`max-md:hidden ${iconButton(activeSection === "search")}`}
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            onClick={onToggleTvMode}
            aria-pressed={tvMode}
            title="Amplia a interface e o foco para uso com controle remoto"
            className={`max-md:hidden ${iconButton(tvMode)}`}
          >
            <Tv className="h-5 w-5" />
            <span className="max-lg:sr-only">Modo TV</span>
          </button>
          <button
            onClick={() => onChangeSection("admin")}
            aria-current={activeSection === "admin" ? "page" : undefined}
            className={iconButton(activeSection === "admin")}
          >
            <ListVideo className="h-5 w-5" />
            <span className="max-lg:sr-only">
              {isAdmin || allowUserPlaylists ? "Minhas listas" : "Minha TV"}
            </span>
          </button>
          {isAdmin && (
            <Link
              href="/admin"
              title="Painel Master da Plataforma (Usuários e Sessões)"
              className="flex h-11 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-lamp/15 px-3 text-sm font-bold text-lamp transition-colors hover:bg-lamp hover:text-black"
            >
              <ShieldCheck className="h-5 w-5" />
              <span className="max-lg:sr-only">Admin</span>
            </Link>
          )}
          {onLogout && (
            <button
              onClick={onLogout}
              title={userName ? `Sair de ${userName}` : "Sair da conta"}
              aria-label="Sair da conta"
              className={iconButton(false)}
            >
              <LogOut className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {[...MAIN_ITEMS, SEARCH_ITEM].map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onChangeSection(item.id)}
              aria-current={active ? "page" : undefined}
              className={`flex h-15 flex-col items-center justify-center gap-1 text-xs -outline-offset-4 ${
                active ? "font-bold text-white" : "font-medium text-muted"
              }`}
            >
              <Icon className="h-5.5 w-5.5" />
              {item.shortLabel}
            </button>
          );
        })}
      </nav>
    </>
  );
}
