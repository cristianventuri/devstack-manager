import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Download, Ellipsis, Layers, Plus, Upload } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import { Resizer } from "../components/Resizer";
import { Button, IconButton, Menu } from "../components/ui";
import type { Stack } from "../api/types";
import { DEFAULT_PREFS } from "../prefs";
import { isCardDrag, type DragData, type DropData } from "../dnd";
import { openDialog, setState, useStore } from "../store";
import { StackCard } from "./StackCard";

function NewStackDropZone() {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: "new-stack", data: { kind: "new-stack" } satisfies DropData });
  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed px-4 py-6 text-center text-xs font-medium transition ${
        isOver ? "scale-[1.02] border-brand-400 bg-brand-500/10 text-brand-200" : "border-white/10 text-zinc-500"
      }`}
    >
      <Plus className="h-5 w-5" />
      {t("stacks.dropToCreate")}
    </div>
  );
}

function EmptyStacks() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-gradient-to-b from-white/[0.03] to-transparent px-5 py-8 text-center ring-1 ring-white/[0.05]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-400 ring-1 ring-brand-500/20">
        <Layers className="h-6 w-6" />
      </div>
      <div>
        <p className="text-sm font-semibold text-zinc-100">{t("stacks.empty.title")}</p>
        <p className="mt-1 text-[12.5px] leading-5 text-zinc-400">
          {t("stacks.empty.description")}
        </p>
      </div>
      <Button variant="primary" size="sm" onClick={() => openDialog({ type: "stack-form" })}>
        <Plus className="h-3.5 w-3.5" /> {t("stacks.newStack")}
      </Button>
    </div>
  );
}

/** Ativa ou mudando de estado: fica na seção do topo até terminar de parar, sem pular de lugar no meio. */
const isLive = ({ status }: Stack) => status.active || status.state === "starting" || status.state === "stopping";

function StackSection({ title, stacks, dragging }: { title?: string; stacks: Stack[]; dragging: DragData | null }) {
  if (!stacks.length) return null;
  return (
    <section className="space-y-3">
      {title && (
        <h3 className="flex items-center gap-2 px-1 text-[10.5px] font-semibold tracking-wider text-zinc-500 uppercase">
          {title}
          <span className="tabular-nums">{stacks.length}</span>
          <span className="h-px flex-1 bg-white/[0.06]" />
        </h3>
      )}
      <SortableContext items={stacks.map((s) => `stack:${s.id}`)} strategy={verticalListSortingStrategy}>
        {stacks.map((stack) => (
          <StackCard key={stack.id} stack={stack} dragging={dragging} />
        ))}
      </SortableContext>
    </section>
  );
}

export function StacksSidebar({ dragging }: { dragging: DragData | null }) {
  const { t } = useTranslation();
  const stacks = useStore((s) => s.stacks);
  const width = useStore((s) => s.sidebarWidth);
  const fileRef = useRef<HTMLInputElement>(null);
  const running = stacks.filter((s) => s.status.active && s.status.running > 0).length;
  const live = stacks.filter(isLive);
  const idle = stacks.filter((s) => !isLive(s));
  // Só separa em seções quando há as duas; senão o título é ruído.
  const split = live.length > 0 && idle.length > 0;

  return (
    <aside style={{ width }} className="relative flex shrink-0 flex-col border-r border-white/[0.06] bg-zinc-950/40">
      <Resizer
        edge="right"
        width={width}
        min={280}
        max={640}
        defaultWidth={DEFAULT_PREFS.sidebarWidth}
        label={t("stacks.resize")}
        onResize={(sidebarWidth) => setState({ sidebarWidth })}
      />
      <div className="flex items-center gap-2 px-4 pt-5 pb-3">
        <h2 className="text-[13px] font-semibold text-zinc-200">{t("stacks.title")}</h2>
        <span className="rounded-md bg-white/[0.05] px-1.5 text-[11px] text-zinc-400 tabular-nums">{stacks.length}</span>
        {running > 0 && <span className="text-[11px] text-emerald-300">{t("stacks.upCount", { count: running })}</span>}
        <div className="ml-auto flex items-center gap-1">
          <Menu
            trigger={({ onClick, open }) => (
              <IconButton label={t("stacks.importExport")} onClick={onClick} active={open}>
                <Ellipsis className="h-4 w-4" />
              </IconButton>
            )}
            items={[
              { label: t("stacks.import"), icon: <Upload />, onSelect: () => fileRef.current?.click() },
              { label: t("stacks.exportAll"), icon: <Download />, disabled: !stacks.length, onSelect: () => actions.exportStacks(stacks) },
            ]}
          />
          <Button size="sm" variant="primary" onClick={() => openDialog({ type: "stack-form" })}>
            <Plus className="h-3.5 w-3.5" /> {t("stacks.new")}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {stacks.length === 0 && !dragging && <EmptyStacks />}
        <StackSection title={split ? t("stacks.sections.live") : undefined} stacks={live} dragging={dragging} />
        <StackSection title={split ? t("stacks.sections.idle") : undefined} stacks={idle} dragging={dragging} />
        {isCardDrag(dragging) && <NewStackDropZone />}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) actions.importStacks(file);
          e.target.value = "";
        }}
      />
    </aside>
  );
}
