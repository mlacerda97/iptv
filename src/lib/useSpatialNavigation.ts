"use client";

import { useEffect } from "react";

type Direction = "up" | "down" | "left" | "right";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function isVisibleFocusable(el: HTMLElement): boolean {
  if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getActiveScope(): ParentNode {
  const openDialog = document.querySelector("dialog[open]");
  if (openDialog) return openDialog;
  return document;
}

function findNextFocusable(
  current: HTMLElement,
  direction: Direction
): HTMLElement | null {
  const scope = getActiveScope();
  const candidates = Array.from(
    scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => el !== current && isVisibleFocusable(el));

  if (candidates.length === 0) return null;

  const fromRect = current.getBoundingClientRect();
  const fromCx = fromRect.left + fromRect.width / 2;
  const fromCy = fromRect.top + fromRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;

    const dx = cx - fromCx;
    const dy = cy - fromCy;

    let primary = 0;
    let secondary = 0;

    if (direction === "right") {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === "left") {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === "down") {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === "up") {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Favorece elementos fortemente alinhados na mesma linha (horizontal) ou coluna (vertical)
    const alignedBonus =
      (direction === "left" || direction === "right") &&
      r.bottom >= fromRect.top + 4 &&
      r.top <= fromRect.bottom - 4
        ? 0.45
        : (direction === "up" || direction === "down") &&
            r.right >= fromRect.left + 4 &&
            r.left <= fromRect.right - 4
          ? 0.65
          : 1;

    const score = (primary + secondary * 2.4) * alignedBonus;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

/**
 * Motor global de navegação espacial (D-Pad Android TV / Chromecast / Teclado).
 * - Setas ↑↓←→ navegam geometricamente entre botões, cards e trilhos horizontais.
 * - Não interfere em inputs de texto nem no player em tela cheia ([data-player]).
 * - Botão Voltar (Backspace fora de input ou Escape) chama onBack().
 */
export function useSpatialNavigation(options: {
  enabled: boolean;
  onBack?: () => void;
}) {
  const { enabled, onBack } = options;

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      // Player tela cheia tem seus próprios atalhos (↑↓ zapping, Espaço, C, ESC)
      if (document.querySelector("[data-player]")) return;

      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Backspace" && !isTextField) {
        if (!document.querySelector("dialog[open]") && onBack) {
          e.preventDefault();
          onBack();
        }
        return;
      }

      if (e.key === "Escape" && !document.querySelector("dialog[open]") && onBack) {
        e.preventDefault();
        onBack();
        return;
      }

      const dirMap: Record<string, Direction> = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
      };
      const direction = dirMap[e.key];
      if (!direction) return;

      // Dentro de input de texto, permite setas esquerda/direita para mover o cursor de texto
      if (isTextField && (direction === "left" || direction === "right")) {
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const scope = getActiveScope();

      // Se nenhum elemento válido está focado ainda, foca o primeiro elemento principal visível
      if (
        !active ||
        active === document.body ||
        active === document.documentElement ||
        !isVisibleFocusable(active)
      ) {
        const first = Array.from(
          scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).find(isVisibleFocusable);
        if (first) {
          e.preventDefault();
          first.focus({ preventScroll: true });
          first.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
        return;
      }

      let next = findNextFocusable(active, direction);
      if (next) {
        const isTvMode = document.body.dataset.tvMode === "true";

        // Ao subir do conteúdo para o topo, aterrissa na aba ativa atual em vez de pular para outra aba
        if (
          direction === "up" &&
          !active.closest("header") &&
          next.closest("header")
        ) {
          const activeTab = document.querySelector<HTMLElement>(
            'header [data-tv-auto-tab="true"][aria-current="page"]'
          );
          if (activeTab && isVisibleFocusable(activeTab)) {
            next = activeTab;
          }
        }

        e.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
          inline: "nearest",
        });

        // No Modo TV, mover ← / → nas abas principais (Início, TV ao vivo, Filmes, Séries) entra automaticamente
        if (
          isTvMode &&
          (direction === "left" || direction === "right") &&
          next.dataset.tvAutoTab === "true" &&
          next.getAttribute("aria-current") !== "page"
        ) {
          next.click();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onBack]);
}
