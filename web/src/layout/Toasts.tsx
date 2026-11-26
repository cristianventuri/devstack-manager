import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { dismissToast, useStore } from "../store";

const ICONS = {
  success: <CircleCheck className="h-4 w-4 text-emerald-400" />,
  error: <CircleAlert className="h-4 w-4 text-red-400" />,
  info: <Info className="h-4 w-4 text-sky-400" />,
};

export function Toasts() {
  const { t } = useTranslation();
  const toasts = useStore((s) => s.toasts);
  const ref = useRef<HTMLDivElement>(null);

  // Popover fica na top layer: sem isso, os avisos ficam atrás do backdrop de um diálogo aberto (showModal).
  // Reabrir a cada aviso o coloca acima do diálogo mais recente.
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);

  return (
    <div
      ref={ref}
      popover="manual"
      style={{ inset: "4rem 1rem auto auto" }}
      className="pointer-events-none m-0 hidden w-96 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 open:flex"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex animate-fade-up items-start gap-3 rounded-xl bg-zinc-900/95 px-3.5 py-3 shadow-2xl ring-1 shadow-black/50 ring-white/10 backdrop-blur"
        >
          <span className="mt-0.5">{ICONS[toast.level]}</span>
          <p className="min-w-0 flex-1 text-[13px] leading-5 break-words text-zinc-200">{toast.message}</p>
          <button type="button" onClick={() => dismissToast(toast.id)} className="rounded p-0.5 text-zinc-500 hover:text-white" aria-label={t("common.close")}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
