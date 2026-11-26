import type { DotState, Tone } from "./ui";

export type CardStatus = "running" | "transition" | "stopped" | "failed";

type StatusStyle = { card: string; line: string; icon: string; badge: Tone; dot: DotState };

/** Mesma ênfase para todos os estados: borda, linha no topo, ícone e selo na cor do estado. */
export const CARD_STATUS: Record<CardStatus, StatusStyle> = {
  running: {
    card: "ring-emerald-500/30 shadow-emerald-500/[0.08]",
    line: "via-emerald-400/90",
    icon: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25",
    badge: "green",
    dot: "running",
  },
  transition: {
    card: "ring-amber-500/25",
    line: "via-amber-400/80",
    icon: "bg-amber-500/10 text-amber-300 ring-amber-500/25",
    badge: "amber",
    dot: "warning",
  },
  stopped: {
    card: "ring-white/[0.09]",
    line: "via-zinc-500/70",
    icon: "bg-white/[0.05] text-zinc-400 ring-white/[0.1]",
    badge: "neutral",
    dot: "stopped",
  },
  failed: {
    card: "ring-red-500/30 shadow-red-500/[0.08]",
    line: "via-red-400/80",
    icon: "bg-red-500/10 text-red-300 ring-red-500/25",
    badge: "red",
    dot: "error",
  },
};

/** Hover dos cards: leve elevação, sombra e borda na cor da marca (a linha do topo acende junto, ver StatusLine). */
export const CARD_HOVER = "hover:-translate-y-0.5 hover:bg-zinc-900 hover:shadow-xl hover:shadow-black/25 hover:ring-brand-500/40";

export function StatusLine({ status }: { status: CardStatus }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent to-transparent transition-colors duration-200 group-hover:via-brand-400 ${CARD_STATUS[status].line}`}
    />
  );
}
