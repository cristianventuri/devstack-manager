import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Container, FolderGit2, GripVertical, Layers } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Spinner } from "./components/ui";
import { Dialogs } from "./dialogs/Dialogs";
import { DockerView } from "./docker/DockerView";
import { collisionDetection, followCursor, handleDragEnd, isCardDrag, type DragData } from "./dnd";
import { Toasts } from "./layout/Toasts";
import { TopBar } from "./layout/TopBar";
import { ProjectsView } from "./projects/ProjectsView";
import { StacksSidebar } from "./stacks/StacksSidebar";
import { setState, useStore } from "./store";
import { TerminalDock } from "./terminal/TerminalDock";

function useGlobalShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      } else if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        setState((s) => ({ dockOpen: !s.dockOpen }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function useDocumentTitle() {
  const sessions = useStore((s) => s.sessions);
  useEffect(() => {
    const running = sessions.filter((s) => s.status === "running" && s.kind !== "stack").length;
    document.title = running ? `(${running}) DevStack Manager` : "DevStack Manager";
  }, [sessions]);
}

function DragPreview({ data }: { data: DragData }) {
  const { t } = useTranslation();
  const { icon, label } =
    data.kind === "project"
      ? { icon: <FolderGit2 className="h-4 w-4 text-brand-400" />, label: data.name }
      : data.kind === "container"
        ? { icon: <Container className="h-4 w-4 text-sky-400" />, label: data.container.compose?.service ?? data.container.name }
        : data.kind === "stack"
          ? { icon: <span className="h-2.5 w-2.5 rounded-full" style={{ background: data.color }} />, label: data.name }
          : { icon: <GripVertical className="h-4 w-4 text-zinc-400" />, label: data.label };
  return (
    <div className="flex w-max -rotate-2 cursor-grabbing items-center gap-2.5 rounded-xl bg-zinc-800/95 px-3.5 py-2.5 text-[13px] font-medium text-white shadow-2xl ring-1 shadow-black/60 ring-brand-500/40 backdrop-blur">
      {icon}
      {label}
      {isCardDrag(data) && <span className="text-xs font-normal text-zinc-400">{t("app.dropOnStack")}</span>}
    </div>
  );
}

function Splash() {
  const { t } = useTranslation();
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-xl shadow-brand-500/30">
        <Layers className="h-7 w-7 text-on-accent" />
      </div>
      <div className="flex items-center gap-2 text-sm text-zinc-400">
        <Spinner /> {t("app.connecting")}
      </div>
    </div>
  );
}

export function App() {
  const loaded = useStore((s) => s.loaded);
  const view = useStore((s) => s.view);
  const dockOpen = useStore((s) => s.dockOpen);
  const dockMax = useStore((s) => s.dockMax);
  const [dragging, setDragging] = useState<DragData | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  useGlobalShortcuts();
  useDocumentTitle();

  if (!loaded) return <Splash />;

  const terminalFullscreen = dockOpen && dockMax;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={(e) => setDragging(e.active.data.current as DragData)}
      onDragEnd={(e) => {
        setDragging(null);
        handleDragEnd(e);
      }}
      onDragCancel={() => setDragging(null)}
    >
      <div className="flex h-screen flex-col">
        <TopBar />
        <div className={`min-h-0 flex-1 ${terminalFullscreen ? "hidden" : "flex"}`}>
          <StacksSidebar dragging={dragging} />
          <main className="flex min-w-0 flex-1 flex-col">{view === "projects" ? <ProjectsView /> : <DockerView />}</main>
        </div>
        <TerminalDock />
      </div>
      <DragOverlay dropAnimation={null} modifiers={dragging?.kind === "stack-item" ? undefined : [followCursor]}>
        {dragging && <DragPreview data={dragging} />}
      </DragOverlay>
      <Dialogs />
      <Toasts />
    </DndContext>
  );
}
