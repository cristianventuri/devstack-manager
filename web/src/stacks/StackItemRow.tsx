import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, Container, FolderGit2, GripVertical, Hourglass, Link2, Pencil, RotateCw, Terminal, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { actions, itemTitle } from "../actions";
import type { ItemState, Stack, StackItem } from "../api/types";
import { IconButton, Spinner, StatusDot } from "../components/ui";
import type { DragData } from "../dnd";
import { getState, openDialog, openSession, useStore } from "../store";

const ICONS = { script: FolderGit2, container: Container, command: Terminal };

const STATE_STYLE: Record<ItemState, string> = {
  running: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25",
  starting: "bg-sky-500/10 text-sky-300 ring-sky-500/25",
  waiting: "bg-sky-500/10 text-sky-300 ring-sky-500/25",
  error: "bg-red-500/10 text-red-300 ring-red-500/25",
  missing: "bg-amber-500/10 text-amber-300 ring-amber-500/25",
  done: "bg-white/[0.04] text-zinc-400 ring-white/[0.08]",
  stopped: "bg-white/[0.04] text-zinc-500 ring-white/[0.08]",
  idle: "bg-white/[0.04] text-zinc-500 ring-white/[0.08]",
};

const STATE_TITLE: Record<ItemState, string> = {
  running: "stacks.item.state.running",
  starting: "stacks.item.state.starting",
  waiting: "stacks.item.state.waiting",
  error: "stacks.item.state.error",
  missing: "stacks.item.state.missing",
  done: "stacks.item.state.done",
  stopped: "stacks.item.state.stopped",
  idle: "stacks.item.state.idle",
};

function subtitle(item: StackItem) {
  if (item.type === "script") return item.script;
  if (item.type === "container") return item.compose ? `docker compose · ${item.compose.project}` : "docker";
  return item.command;
}

function StateIndicator({ state }: { state: ItemState }) {
  if (state === "starting" || state === "waiting") return <Spinner className="h-3.5 w-3.5 text-sky-400" />;
  if (state === "done") return <Check className="h-3.5 w-3.5 text-zinc-500" />;
  if (state === "running") return <StatusDot state="running" />;
  if (state === "error") return <StatusDot state="error" />;
  if (state === "missing") return <StatusDot state="warning" />;
  return <StatusDot state="stopped" />;
}

/** Abre o terminal do item: o processo do script/comando ou os logs do container. */
function openItem(stack: Stack, item: StackItem) {
  if (item.type === "container") {
    const container = getState().docker.containers.find((c) =>
      item.compose ? c.compose?.project === item.compose.project && c.compose?.service === item.compose.service : c.name === item.name,
    );
    if (container) actions.containerAction(container.name, "logs");
    return;
  }
  const id = item.type === "script" ? `script:${item.project}:${item.script}` : `cmd:${stack.id}:${item.id}`;
  if (getState().sessions.some((s) => s.id === id)) openSession(id);
}

export function StackItemRow({ stack, item, index }: { stack: Stack; item: StackItem; index: number }) {
  const label = itemTitle(item);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: `item:${stack.id}:${item.id}`,
    data: { kind: "stack-item", stackId: stack.id, itemId: item.id, label } satisfies DragData,
  });
  const state = stack.status.items[item.id] ?? "stopped";
  const via = stack.status.via[item.id];
  const sharedWith = useStore((s) => s.stacks).filter((other) => stack.status.shared[item.id]?.includes(other.id));
  const holders = sharedWith.filter((other) => other.status.active);
  const Icon = ICONS[item.type];
  const { t } = useTranslation();
  const stateTitle = via ? t("stacks.item.via", { script: via }) : t(STATE_TITLE[state]);
  // Com a stack iniciando/parando, o servidor recusa: ela já está mexendo nos itens.
  const stackBusy = stack.status.state === "starting" || stack.status.state === "stopping";
  const canRestart = !stackBusy && (state === "running" || state === "error" || state === "done");

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group/item relative flex items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-0.5 transition-colors hover:bg-white/[0.04] ${isDragging ? "z-10 bg-zinc-800 opacity-90 shadow-xl ring-1 ring-white/10" : ""}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={t("stacks.item.reorder", { label })}
        className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center text-zinc-700 transition group-hover/item:text-zinc-400 active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <span className="w-3 shrink-0 text-center text-[10px] font-medium text-zinc-600 tabular-nums">{index + 1}</span>
      <div title={stateTitle} className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 transition ${STATE_STYLE[state]}`}>
        <Icon className="h-3.5 w-3.5" />
      </div>
      <button type="button" onClick={() => openItem(stack, item)} className="min-w-0 flex-1 text-left" title={`${label} · ${subtitle(item)}\n${t("stacks.item.openHint")}`}>
        <div className="truncate text-[12.5px] leading-4 font-medium text-zinc-200">{label}</div>
        <div className="truncate font-mono text-[10.5px] leading-4 text-zinc-500">
          {subtitle(item)}
          {via && <span className="text-amber-300/80"> · {t("stacks.item.runningWith", { script: via })}</span>}
        </div>
      </button>
      {sharedWith.length > 0 && (
        <span
          title={t("stacks.item.sharedHint", { stacks: sharedWith.map((o) => (o.status.active ? t("stacks.item.sharedActive", { name: o.name }) : o.name)).join(", ") })}
          className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[10px] ring-1 ${holders.length ? "bg-violet-500/10 text-violet-300 ring-violet-500/25" : "bg-white/[0.04] text-zinc-400 ring-white/[0.06]"}`}
        >
          <Link2 className="h-2.5 w-2.5" />
          {sharedWith.length}
        </span>
      )}
      {item.waitFor && (
        <span
          title={item.waitFor.type === "port" ? t("stacks.item.waitsPort", { port: item.waitFor.port }) : t("stacks.item.waitsLog", { text: item.waitFor.text })}
          className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md bg-white/[0.04] px-1.5 text-[10px] text-zinc-400 ring-1 ring-white/[0.06]"
        >
          <Hourglass className="h-2.5 w-2.5" />
          {item.waitFor.type === "port" ? `:${item.waitFor.port}` : "log"}
        </span>
      )}
      <span className="flex w-4 shrink-0 justify-center group-hover/item:hidden" title={stateTitle}>
        <StateIndicator state={state} />
      </span>
      <div className="hidden shrink-0 items-center group-hover/item:flex">
        {canRestart && (
          <IconButton size="sm" label={t("stacks.item.restart", { label })} onClick={() => actions.restartStackItem(stack, item)}>
            <RotateCw className="h-3 w-3" />
          </IconButton>
        )}
        <IconButton size="sm" label={t("stacks.item.edit")} onClick={() => openDialog({ type: "stack-item", stackId: stack.id, item })}>
          <Pencil className="h-3 w-3" />
        </IconButton>
        <IconButton size="sm" label={t("stacks.item.remove")} onClick={() => actions.removeItem(stack, item.id)} className="hover:!text-red-300">
          <X className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    </li>
  );
}
