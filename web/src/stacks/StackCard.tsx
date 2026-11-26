import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownToLine,
  ChevronRight,
  Download,
  Ellipsis,
  GripVertical,
  MousePointerClick,
  PackagePlus,
  Pencil,
  Play,
  RotateCw,
  ScrollText,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { actions, itemTitle } from "../actions";
import type { Stack, StackStatus } from "../api/types";
import { IconButton, Menu, Spinner, StatusDot, type DotState } from "../components/ui";
import { isCardDrag, type DragData } from "../dnd";
import { confirm, openDialog, openSession, setState, useStore } from "../store";
import { StackItemRow } from "./StackItemRow";

/** Bolinha ao lado do nome: neutra parada, verde no ar, amarela parcial, azul em transição, vermelha com erro. */
function dotState({ state, active, running, total }: StackStatus): DotState {
  if (state === "error") return "error";
  if (state === "starting" || state === "stopping") return "starting";
  if (!active) return "stopped";
  return running === total ? "running" : "warning";
}

function StatusLine({ stack }: { stack: Stack }) {
  const { t } = useTranslation();
  const { state, active, running, total, error, current } = stack.status;
  const currentItem = stack.items.find((i) => i.id === current);
  const base = "truncate text-[11.5px] leading-4";
  if (state === "starting") {
    return (
      <p className={`${base} text-sky-300`}>
        {t("stacks.status.starting", { item: currentItem ? itemTitle(currentItem) : "…" })}
      </p>
    );
  }
  if (state === "stopping") return <p className={`${base} text-zinc-400`}>{t("stacks.status.stopping")}</p>;
  if (state === "error") {
    return (
      <p className={`${base} text-red-300`} title={error ?? undefined}>
        {error ?? t("stacks.status.itemFailed")}
      </p>
    );
  }
  if (!active) {
    // Não foi iniciada por você, mas itens dela podem estar no ar por outra stack (compartilhados) ou à mão.
    return running > 0 ? (
      <p className={`${base} text-zinc-400`} title={t("stacks.status.alreadyUpHint")}>
        {t("stacks.status.stoppedAlreadyUp", { running, total })}
      </p>
    ) : (
      <p className={`${base} text-zinc-500`}>{t("stacks.status.stopped", { count: stack.items.length })}</p>
    );
  }
  return running === total ? (
    <p className={`${base} text-emerald-300`}>{t("stacks.status.up", { running, total })}</p>
  ) : (
    <p className={`${base} text-amber-300`}>{t("stacks.status.partial", { running, total })}</p>
  );
}

function StopButton({ stack, size }: { stack: Stack; size: "sm" | "lg" }) {
  const { t } = useTranslation();
  const starting = stack.status.state === "starting";
  const title = starting
    ? t("stacks.cancelStart")
    : stack.status.active
      ? t("stacks.stopActive")
      : t("stacks.stopInactive");
  return (
    <button
      type="button"
      onClick={() => actions.stackAction(stack, "stop")}
      title={title}
      className={`relative flex shrink-0 items-center justify-center rounded-full ring-1 transition active:scale-90 ${
        starting
          ? "bg-white/[0.07] text-zinc-200 ring-white/10 hover:bg-red-500/20 hover:text-red-300 hover:ring-red-500/30"
          : "bg-red-500/20 text-red-300 ring-red-500/40 shadow-[0_6px_20px_-6px_rgba(239,68,68,0.6)] hover:bg-red-500/30 hover:text-red-200 hover:ring-red-500/60"
      } ${size === "lg" ? "h-9 w-9" : "h-8 w-8"}`}
    >
      {starting && <Spinner className="absolute h-9 w-9 text-sky-400/60" />}
      <Square className={`fill-current ${size === "lg" ? "h-3.5 w-3.5" : "h-3 w-3"}`} />
    </button>
  );
}

/**
 * Ativa e tudo no ar: parar. Senão: iniciar (o que já está no ar, inclusive por outra stack, é reaproveitado).
 * Iniciando: parar cancela o que falta e derruba o que já subiu.
 */
function PrimaryButton({ stack }: { stack: Stack }) {
  const { t } = useTranslation();
  const { state, active, running, total } = stack.status;
  if (state === "stopping") {
    return (
      <button type="button" disabled className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-zinc-400">
        <Spinner className="h-4 w-4" />
      </button>
    );
  }
  if (state === "starting" || (active && total > 0 && running === total)) return <StopButton stack={stack} size="lg" />;
  return (
    <button
      type="button"
      onClick={() => actions.stackAction(stack, "start")}
      disabled={!stack.items.length}
      title={!stack.items.length ? t("stacks.emptyStart") : running ? t("stacks.startRemaining") : t("stacks.start")}
      style={{ background: stack.color, boxShadow: `0 8px 24px -6px ${stack.color}80` }}
      className="flex h-9 w-9 items-center justify-center rounded-full text-on-accent transition hover:brightness-110 active:scale-90 disabled:opacity-30 disabled:shadow-none"
    >
      <Play className="ml-0.5 h-4 w-4 fill-current" />
    </button>
  );
}

function progress(status: StackStatus) {
  return status.total ? Math.round((status.running / status.total) * 100) : 0;
}

export function StackCard({ stack, dragging }: { stack: Stack; dragging: DragData | null }) {
  const { t } = useTranslation();
  // Ordenável entre as stacks e, ao mesmo tempo, alvo para soltar cards de projeto/container.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver: isOverRaw } = useSortable({
    id: `stack:${stack.id}`,
    data: { kind: "stack", stackId: stack.id, name: stack.name, color: stack.color } satisfies DragData,
  });
  const collapsedStacks = useStore((s) => s.collapsedStacks);
  const hasLog = useStore((s) => s.sessions.some((x) => x.id === `stack:${stack.id}`));
  const stacks = useStore((s) => s.stacks);
  const collapsed = collapsedStacks.includes(stack.id);
  const { state, active, running, total } = stack.status;
  const accepting = isCardDrag(dragging);
  const isOver = accepting && isOverRaw;
  const live = (active && running > 0) || state === "starting";
  const busy = state === "starting" || state === "stopping";

  // Outras stacks ativas que seguram itens desta: um "parar" normal mantém esses itens no ar.
  const holders = [...new Set(Object.values(stack.status.shared).flat())]
    .map((id) => stacks.find((s) => s.id === id))
    .filter((s): s is Stack => Boolean(s?.status.active));

  const toggle = () =>
    setState({ collapsedStacks: collapsed ? collapsedStacks.filter((id) => id !== stack.id) : [...collapsedStacks, stack.id] });

  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isOver
      ? { boxShadow: `0 0 0 2px ${stack.color}, 0 20px 40px -12px ${stack.color}55` }
      : accepting
        ? { boxShadow: `0 0 0 1px ${stack.color}66` }
        : {}),
  };

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`group/stack relative overflow-hidden rounded-2xl bg-zinc-900/70 ring-1 ring-white/[0.06] transition-[box-shadow,background-color,opacity,scale] duration-200 ${isOver ? "scale-[1.015] bg-zinc-900" : ""} ${isDragging ? "z-10 opacity-50" : ""}`}
    >
      <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${stack.color}, ${stack.color}10)` }} />
      {live && <div className="pointer-events-none absolute -top-12 -left-12 h-32 w-32 rounded-full opacity-25 blur-3xl" style={{ background: stack.color }} />}

      {/* pl-2 + grip w-4: mesma coluna do grip dos itens (px-1.5 da lista + pl-0.5 da linha). */}
      <header className="relative flex items-center gap-1 py-3 pr-2.5 pl-2">
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t("stacks.reorder", { name: stack.name })}
          title={t("stacks.reorder", { name: stack.name })}
          className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center text-zinc-700 transition group-hover/stack:text-zinc-400 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? t("stacks.expand") : t("stacks.collapse")}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
        >
          <ChevronRight className={`h-4 w-4 transition-transform ${collapsed ? "" : "rotate-90"}`} />
        </button>
        <div className="ml-1 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <StatusDot state={dotState(stack.status)} />
            <h3 className="truncate text-[14px] leading-5 font-semibold text-white" onDoubleClick={() => openDialog({ type: "stack-form", stack })}>
              {stack.name}
            </h3>
          </div>
          {/* Recuo = bolinha (w-2) + gap-2: o status alinha com o nome. */}
          <div className="pl-4">
            <StatusLine stack={stack} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {active && running > 0 && !busy && (
            <IconButton label={t("stacks.restart")} onClick={() => actions.stackAction(stack, "restart")}>
              <RotateCw className="h-4 w-4" />
            </IconButton>
          )}
          {running > 0 && !busy && !(active && running === total) && <StopButton stack={stack} size="sm" />}
          <PrimaryButton stack={stack} />
          <Menu
            trigger={({ onClick, open }) => (
              <IconButton label={t("stacks.moreActions")} onClick={onClick} active={open}>
                <Ellipsis className="h-4 w-4" />
              </IconButton>
            )}
            items={[
              { label: t("stacks.menu.edit"), icon: <Pencil />, onSelect: () => openDialog({ type: "stack-form", stack }) },
              {
                label: t("stacks.menu.addCommand"),
                icon: <Terminal />,
                hint: t("stacks.menu.addCommandHint"),
                onSelect: () => openDialog({ type: "stack-item", stackId: stack.id, item: { type: "command", label: "", project: null, command: "", waitFor: null } }),
              },
              { label: t("stacks.menu.viewLog"), icon: <ScrollText />, disabled: !hasLog, onSelect: () => openSession(`stack:${stack.id}`) },
              ...(holders.length && running > 0
                ? [
                    {
                      label: t("stacks.menu.forceStop"),
                      icon: <Square />,
                      danger: true,
                      onSelect: () =>
                        confirm({
                          title: t("stacks.forceStopConfirm", { name: stack.name }),
                          description: t("stacks.forceStopDescription", { stacks: holders.map((h) => h.name).join(", ") }),
                          confirmLabel: t("stacks.forceStopConfirmLabel"),
                          danger: true,
                          onConfirm: () => actions.stackAction(stack, "stop", { force: true }),
                        }),
                    },
                  ]
                : []),
              "separator",
              { label: t("stacks.menu.pullAll"), icon: <ArrowDownToLine />, onSelect: () => actions.stackAction(stack, "pull") },
              { label: t("stacks.menu.installAll"), icon: <PackagePlus />, onSelect: () => actions.stackAction(stack, "install") },
              "separator",
              { label: t("stacks.menu.export"), icon: <Download />, onSelect: () => actions.exportStacks([stack], `stack-${stack.name.toLowerCase().replace(/\W+/g, "-")}.json`) },
              { label: t("stacks.menu.delete"), icon: <Trash2 />, danger: true, onSelect: () => actions.deleteStack(stack) },
            ]}
          />
        </div>
      </header>

      {active && total > 0 && running > 0 && running < total && (
        <div className="mx-3 mb-2 h-1 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${progress(stack.status)}%`, background: stack.color }} />
        </div>
      )}

      {!collapsed &&
        (stack.items.length ? (
          <SortableContext items={stack.items.map((i) => `item:${stack.id}:${i.id}`)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-0.5 px-1.5 pb-2">
              {stack.items.map((item, index) => (
                <StackItemRow key={item.id} stack={stack} item={item} index={index} />
              ))}
            </ul>
          </SortableContext>
        ) : (
          <div
            className={`mx-3 mb-3 flex flex-col items-center gap-1.5 rounded-xl border border-dashed px-3 py-5 text-center text-xs transition ${accepting ? "border-white/25 text-zinc-300" : "border-white/10 text-zinc-500"}`}
          >
            <MousePointerClick className="h-4 w-4" />
            {t("stacks.dropHere")}
          </div>
        ))}

      {isOver && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-2">
          <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-on-accent shadow-lg" style={{ background: stack.color }}>
            {t("stacks.dropToAdd")}
          </span>
        </div>
      )}
    </section>
  );
}
