import { Loader2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-500 text-on-accent shadow-sm shadow-brand-500/30 hover:bg-brand-400",
  secondary: "bg-white/[0.04] text-zinc-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.08] hover:text-white",
  ghost: "text-zinc-400 hover:bg-white/[0.06] hover:text-white",
  danger: "bg-red-500/90 text-on-accent shadow-sm shadow-red-500/25 hover:bg-red-500",
  success: "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/25 hover:bg-emerald-500/25",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "xs" | "sm" | "md" }) {
  const sizing = { xs: "h-6 px-2 text-[11px]", sm: "h-7 px-2.5 text-xs", md: "h-9 px-3.5 text-sm" }[size];
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:pointer-events-none disabled:opacity-40 ${sizing} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

/** Botão só com ícone: `label` vira aria-label e tooltip. */
export function IconButton({
  label,
  className = "",
  active = false,
  size = "md",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-2 focus-visible:outline-brand-500 active:scale-95 disabled:pointer-events-none disabled:opacity-30 ${size === "sm" ? "h-6 w-6" : "h-8 w-8"} ${active ? "bg-white/[0.08] text-white" : ""} ${className}`}
      {...props}
    />
  );
}

export type Tone = "neutral" | "green" | "amber" | "red" | "sky" | "violet" | "brand";

const TONES: Record<Tone, string> = {
  neutral: "bg-white/[0.04] text-zinc-400 ring-white/[0.08]",
  green: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20",
  amber: "bg-amber-500/10 text-amber-300 ring-amber-500/25",
  red: "bg-red-500/10 text-red-300 ring-red-500/25",
  sky: "bg-sky-500/10 text-sky-300 ring-sky-500/20",
  violet: "bg-violet-500/10 text-violet-300 ring-violet-500/20",
  brand: "bg-brand-500/10 text-brand-300 ring-brand-500/25",
};

export function Badge({
  tone = "neutral",
  icon,
  children,
  onClick,
  title,
  className = "",
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  const base = `inline-flex h-5.5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset ${TONES[tone]} ${className}`;
  if (onClick) {
    return (
      <button type="button" title={title} onClick={onClick} className={`${base} transition hover:brightness-125`}>
        {icon}
        {children}
      </button>
    );
  }
  return (
    <span title={title} className={base}>
      {icon}
      {children}
    </span>
  );
}

export type DotState = "running" | "starting" | "error" | "stopped" | "done" | "warning";

const DOTS: Record<DotState, string> = {
  running: "bg-emerald-400 text-emerald-400/50 animate-pulse-dot",
  starting: "bg-sky-400 text-sky-400/50 animate-pulse-dot",
  error: "bg-red-400 text-red-400/50",
  warning: "bg-amber-400 text-amber-400/50",
  stopped: "bg-zinc-600 text-transparent",
  done: "bg-zinc-500 text-transparent",
};

export function StatusDot({ state, className = "" }: { state: DotState; className?: string }) {
  return <span aria-hidden className={`inline-block h-2 w-2 shrink-0 rounded-full ${DOTS[state]} ${className}`} />;
}

export function Spinner({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
      {icon && (
        <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-400 ring-1 ring-brand-500/20">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-zinc-100">{title}</p>
      {description && <p className="max-w-sm text-sm text-zinc-400">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

const DIALOG_TONES = {
  default: "bg-brand-500/10 text-brand-400 ring-brand-500/20",
  danger: "bg-red-500/10 text-red-400 ring-red-500/20",
  warning: "bg-amber-500/10 text-amber-400 ring-amber-500/20",
};

/** Modal com <dialog> nativo (foco preso e Esc de graça): cabeçalho com ícone/descrição, corpo rolável e rodapé. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  icon,
  tone = "default",
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  tone?: keyof typeof DIALOG_TONES;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg" | "xl";
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  // Só fecha pelo backdrop se o clique começou nele: soltar ali uma seleção de texto não descarta o formulário.
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onMouseDown={(e) => {
        pressedBackdrop.current = e.target === ref.current;
      }}
      onClick={(e) => e.target === ref.current && pressedBackdrop.current && onClose()}
      aria-label={title}
      className={`dialog m-auto w-[calc(100%-2rem)] overflow-visible bg-transparent p-0 text-zinc-100 ${{ md: "max-w-md", lg: "max-w-xl", xl: "max-w-3xl" }[size]}`}
    >
      {open && (
        <div className="dialog-panel flex max-h-[85vh] flex-col rounded-2xl bg-zinc-900 shadow-2xl ring-1 shadow-black/50 ring-white/10">
          <div className="flex items-start gap-3.5 px-6 pt-5 pb-4">
            {icon && (
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${DIALOG_TONES[tone]}`} aria-hidden>
                {icon}
              </div>
            )}
            <div className="min-w-0 flex-1 pt-0.5">
              <h2 className="text-base leading-6 font-semibold text-white">{title}</h2>
              {description && <div className="mt-1 text-sm text-zinc-400">{description}</div>}
            </div>
            <IconButton label={t("common.close")} onClick={onClose} className="-mt-1 -mr-2">
              <X className="h-4 w-4" />
            </IconButton>
          </div>
          {children && <div className="min-h-0 overflow-y-auto px-6 pb-5">{children}</div>}
          {footer && <div className="flex justify-end gap-2 rounded-b-2xl border-t border-white/[0.06] bg-white/[0.02] px-6 py-3.5">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export type MenuItem =
  | { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean; hint?: string }
  | "separator";

/** Menu suspenso preso ao botão que o abre (portal: não é cortado por containers com overflow). */
export function Menu({ trigger, items, align = "right" }: { trigger: (props: { onClick: () => void; open: boolean }) => ReactNode; items: MenuItem[]; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !anchorRef.current || !panelRef.current) return;
    const anchor = anchorRef.current.getBoundingClientRect();
    const panel = panelRef.current.getBoundingClientRect();
    let top = anchor.bottom + 6;
    if (top + panel.height > window.innerHeight - 8) top = Math.max(8, anchor.top - panel.height - 6);
    const left = align === "right" ? anchor.right - panel.width : anchor.left;
    setPos({ top, left: Math.max(8, Math.min(left, window.innerWidth - panel.width - 8)) });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!panelRef.current?.contains(e.target as Node) && !anchorRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <span ref={anchorRef} className="inline-flex" onPointerDown={(e) => e.stopPropagation()}>
        {trigger({ onClick: () => setOpen((v) => !v), open })}
      </span>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            style={{ top: pos.top, left: pos.left }}
            className="menu-panel fixed z-50 min-w-52 rounded-xl bg-zinc-900 p-1.5 shadow-2xl ring-1 shadow-black/50 ring-white/10"
          >
            {items.map((item, i) =>
              item === "separator" ? (
                <div key={i} className="my-1 h-px bg-white/[0.06]" />
              ) : (
                <button
                  key={i}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition disabled:opacity-40 ${item.danger ? "text-red-300 hover:bg-red-500/10" : "text-zinc-200 hover:bg-white/[0.06]"}`}
                >
                  <span className="flex h-4 w-4 items-center justify-center text-zinc-400 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>
                  <span className="flex-1">{item.label}</span>
                  {item.hint && <span className="text-[11px] text-zinc-500">{item.hint}</span>}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${checked ? "bg-brand-500" : "bg-zinc-700"}`}
    >
      <span className={`h-4 w-4 rounded-full bg-on-accent shadow transition ${checked ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-xl bg-white/[0.03] p-1 ring-1 ring-white/[0.06]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition ${size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3.5 text-[13px]"} ${value === option.value ? "bg-white/[0.09] text-white shadow-sm" : "text-zinc-400 hover:text-zinc-200"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
