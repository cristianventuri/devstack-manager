import {
  ArrowDownToLine,
  Bug,
  ChevronDown,
  ChevronUp,
  Container,
  Copy,
  Eraser,
  FolderGit2,
  Layers,
  ListX,
  Maximize2,
  Minimize2,
  PackagePlus,
  Plus,
  RotateCw,
  Search,
  Square,
  SquareTerminal,
  Terminal,
  Unplug,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { actions } from "../actions";
import type { Session } from "../api/types";
import { Resizer } from "../components/Resizer";
import { Button, EmptyState, IconButton, StatusDot } from "../components/ui";
import { copyText } from "../lib/clipboard";
import { DEFAULT_PREFS } from "../prefs";
import { setState, useStore } from "../store";
import { ErrorsPanel } from "./ErrorsPanel";
import { terminalGroups, type TerminalGroup } from "./groups";
import { clearSearch, clearTerminal, focusTerminal, searchTerminal, selectionText, setSearchShortcut, terminalText } from "./terminals";
import { TerminalView } from "./TerminalView";

function sessionTone(session: Session) {
  if (session.status === "running") return "text-emerald-400";
  if (session.exitCode !== 0 && !session.stoppedByUser) return "text-red-400";
  return "text-zinc-500";
}

function SessionIcon({ session }: { session: Session }) {
  const className = `h-3.5 w-3.5 shrink-0 ${sessionTone(session)}`;
  switch (session.kind) {
    case "script":
      return <FolderGit2 className={className} />;
    case "stack":
      return <Layers className={className} />;
    case "docker":
      return <Container className={className} />;
    case "shell":
      return <SquareTerminal className={className} />;
    case "action":
      if (session.meta.action === "pull") return <ArrowDownToLine className={className} />;
      if (session.meta.action === "install") return <PackagePlus className={className} />;
      return <Unplug className={className} />;
    default:
      return <Terminal className={className} />;
  }
}

// Nomes dos grupos fixos ("Todos"/"Avulsos") são traduzidos na hora de exibir.
function groupName(group: TerminalGroup, t: TFunction) {
  if (group.kind === "all") return t("terminal.groups.all");
  if (group.kind === "other") return t("terminal.groups.other");
  return group.name;
}

function Tab({ session, active }: { session: Session; active: boolean }) {
  const { t } = useTranslation();
  const select = () => {
    setState({ activeSession: session.id });
    requestAnimationFrame(() => focusTerminal(session.id));
  };
  return (
    <div
      role="tab"
      aria-selected={active}
      onClick={select}
      onAuxClick={(e) => e.button === 1 && actions.closeSession(session.id)}
      title={`${session.title}\n${session.cwd}`}
      className={`group relative flex max-w-64 shrink-0 cursor-pointer items-center gap-2 border-r border-white/[0.05] pr-1.5 pl-3 text-[12px] transition ${
        active ? "bg-term text-zinc-100" : "text-zinc-500 hover:bg-white/[0.03] hover:text-zinc-300"
      }`}
    >
      {active && <span className="absolute inset-x-0 top-0 h-0.5 bg-brand-500" />}
      {session.status === "running" && session.kind !== "stack" ? <StatusDot state="running" className="h-1.5 w-1.5" /> : null}
      <SessionIcon session={session} />
      <span className="truncate">{session.title}</span>
      {session.errorCount > 0 && <span className="rounded bg-red-500/20 px-1 text-[10px] font-semibold text-red-300 tabular-nums">{session.errorCount}</span>}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          actions.closeSession(session.id);
        }}
        aria-label={session.status === "running" ? t("terminal.stopAndClose") : t("common.close")}
        title={session.status === "running" ? t("terminal.stopAndClose") : t("common.close")}
        className={`rounded p-0.5 text-zinc-500 transition hover:bg-white/10 hover:text-white ${active ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

function SearchBar({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [notFound, setNotFound] = useState(false);
  const find = (direction: "next" | "previous", q = query) => setNotFound(!!q && !searchTerminal(sessionId, q, direction));
  const close = () => {
    clearSearch(sessionId);
    onClose();
    focusTerminal(sessionId);
  };
  return (
    <div className="absolute top-2 right-5 z-10 flex animate-fade-up items-center gap-1 rounded-xl bg-zinc-900/95 py-1 pr-1 pl-2.5 shadow-2xl ring-1 ring-white/10 backdrop-blur">
      <Search className="h-3.5 w-3.5 text-zinc-500" />
      <input
        autoFocus
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          find("next", e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") find(e.shiftKey ? "previous" : "next");
          if (e.key === "Escape") close();
        }}
        placeholder={t("terminal.searchPlaceholder")}
        className="h-7 w-56 bg-transparent text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
      />
      {notFound && <span className="pr-1 text-[11px] text-red-300">{t("terminal.noResults")}</span>}
      <IconButton size="sm" label={t("terminal.previous")} onClick={() => find("previous")}>
        <ChevronUp className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton size="sm" label={t("terminal.next")} onClick={() => find("next")}>
        <ChevronDown className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton size="sm" label={t("terminal.closeSearch")} onClick={close}>
        <X className="h-3.5 w-3.5" />
      </IconButton>
    </div>
  );
}

function ExitBanner({ session }: { session: Session }) {
  const { t, i18n } = useTranslation();
  const failed = session.exitCode !== 0 && !session.stoppedByUser;
  const label = session.stoppedByUser ? t("terminal.exit.stopped") : failed ? t("terminal.exit.failed", { code: session.exitCode }) : t("terminal.exit.finished");
  return (
    <div
      className={`mx-3 mb-2.5 flex shrink-0 items-center gap-3 rounded-xl px-3.5 py-2 text-xs ring-1 ${failed ? "bg-red-950/60 text-red-200 ring-red-500/25" : "bg-zinc-900/90 text-zinc-300 ring-white/10"}`}
    >
      <StatusDot state={failed ? "error" : "stopped"} />
      <span className="font-medium">{label}</span>
      {session.endedAt && <span className="text-zinc-500">{new Date(session.endedAt).toLocaleTimeString(i18n.language)}</span>}
      <div className="ml-auto flex gap-1.5">
        <Button size="xs" variant="primary" onClick={() => actions.restartSession(session.id)}>
          <RotateCw className="h-3 w-3" /> {session.kind === "shell" ? t("terminal.exit.newShell") : t("terminal.exit.runAgain")}
        </Button>
        <Button size="xs" onClick={() => actions.closeSession(session.id)}>
          {t("terminal.exit.closeTab")}
        </Button>
      </div>
    </div>
  );
}

function ResizeHandle() {
  const { t } = useTranslation();
  const drag = useRef<{ y: number; height: number } | null>(null);
  const height = useStore((s) => s.dockHeight);
  const clamp = (h: number) => Math.round(Math.min(window.innerHeight - 160, Math.max(140, h)));

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    document.body.classList.remove("is-resizing");
  };

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t("terminal.resize")}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        drag.current = { y: e.clientY, height };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add("is-resizing");
      }}
      onPointerMove={(e) => drag.current && setState({ dockHeight: clamp(drag.current.height - (e.clientY - drag.current.y)) })}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => setState({ dockHeight: clamp(window.innerHeight * 0.38) })}
      className="absolute inset-x-0 -top-1 z-20 h-2 cursor-row-resize transition hover:bg-brand-500/40"
    />
  );
}

function CollapsedBar({ sessions }: { sessions: Session[] }) {
  const { t } = useTranslation();
  const running = sessions.filter((s) => s.status === "running" && s.kind !== "stack").length;
  const errors = sessions.reduce((sum, s) => sum + s.errorCount, 0);
  return (
    <button
      type="button"
      onClick={() => setState({ dockOpen: true })}
      className="flex h-9 shrink-0 items-center gap-3 border-t border-white/[0.06] bg-zinc-950/90 px-4 text-xs text-zinc-400 transition hover:text-zinc-100"
    >
      <SquareTerminal className="h-4 w-4" />
      <span className="font-medium">{t("terminal.title")}</span>
      <span className="text-zinc-500 tabular-nums">{sessions.length}</span>
      {running > 0 && (
        <span className="flex items-center gap-1.5 text-emerald-300">
          <StatusDot state="running" className="h-1.5 w-1.5" /> {t("terminal.running", { count: running })}
        </span>
      )}
      {errors > 0 && <span className="text-red-300">{t("terminal.errorsCount", { count: errors })}</span>}
      <span className="ml-auto flex items-center gap-1">
        <kbd className="kbd">Ctrl</kbd>
        <kbd className="kbd">`</kbd>
        <ChevronUp className="ml-1 h-4 w-4" />
      </span>
    </button>
  );
}

function GroupRail({ groups, selected, width }: { groups: TerminalGroup[]; selected: string; width: number }) {
  const { t } = useTranslation();
  const choose = (group: TerminalGroup) => {
    // Ao trocar de grupo, mostra o terminal mais recente dele.
    setState({ terminalGroup: group.id, activeSession: group.sessions.at(-1)?.id ?? null });
  };
  return (
    <nav style={{ width }} aria-label={t("terminal.groups.label")} className="relative flex shrink-0 flex-col border-r border-white/[0.06] bg-zinc-950/70">
      <Resizer
        edge="right"
        width={width}
        min={150}
        max={420}
        defaultWidth={DEFAULT_PREFS.railWidth}
        label={t("terminal.groups.resize")}
        onResize={(railWidth) => setState({ railWidth })}
      />
      <div className="flex h-10 shrink-0 items-center border-b border-white/[0.06] px-3.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
        {t("terminal.title")}
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
        {groups.map((group) => {
          const isSelected = group.id === selected;
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => choose(group)}
              title={group.kind === "stack" ? t("terminal.groups.stackTitle", { name: group.name }) : group.kind === "other" ? t("terminal.groups.otherTitle") : t("terminal.groups.allTitle")}
              className={`relative flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 pl-2.5 text-left text-[12.5px] transition ${
                isSelected ? "bg-white/[0.08] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {isSelected && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full" style={{ background: group.color ?? "#ff5622" }} />}
              {group.kind === "stack" ? (
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${group.running ? "animate-pulse-dot" : "opacity-50"}`}
                  style={{ background: group.color ?? undefined, color: `${group.color}80` }}
                />
              ) : group.kind === "all" ? (
                <Layers className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <SquareTerminal className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{groupName(group, t)}</span>
              {group.errors > 0 && <span className="rounded bg-red-500/20 px-1 text-[10px] font-semibold text-red-300 tabular-nums">{group.errors}</span>}
              <span className="text-[11px] text-zinc-500 tabular-nums" title={t("terminal.groups.counts", { running: group.running, total: group.sessions.length })}>
                {group.running > 0 && <span className="text-emerald-400">{group.running}/</span>}
                {group.sessions.length}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function TerminalDock() {
  const { t } = useTranslation();
  const sessions = useStore((s) => s.sessions);
  const activeId = useStore((s) => s.activeSession);
  const open = useStore((s) => s.dockOpen);
  const max = useStore((s) => s.dockMax);
  const height = useStore((s) => s.dockHeight);
  const errorsOpen = useStore((s) => s.errorsOpen);
  const stacks = useStore((s) => s.stacks);
  const containers = useStore((s) => s.docker.containers);
  const selectedGroup = useStore((s) => s.terminalGroup);
  const pendingFocus = useStore((s) => s.pendingFocus);
  const railWidth = useStore((s) => s.railWidth);
  const [searchOpen, setSearchOpen] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => terminalGroups(sessions, stacks, containers), [sessions, stacks, containers]);
  const current = groups.find((g) => g.id === selectedGroup) ?? groups[0];
  const visible = current.sessions;
  const active = visible.find((s) => s.id === activeId) ?? visible.at(-1) ?? null;
  const showRail = groups.some((g) => g.kind === "stack");
  const finished = visible.filter((s) => s.status === "exited" && s.kind !== "stack");

  // Um terminal aberto por ação (iniciar stack, script...) leva ao grupo dele, se o grupo atual não o mostra.
  useEffect(() => {
    if (!pendingFocus) return;
    const target = groups.find((g) => g.kind !== "all" && g.sessions.some((s) => s.id === pendingFocus));
    if (!target) return; // a sessão ainda não chegou do servidor
    const visibleNow = current.sessions.some((s) => s.id === pendingFocus);
    setState(visibleNow ? { pendingFocus: null } : { pendingFocus: null, terminalGroup: target.id });
  }, [pendingFocus, groups, current]);

  useEffect(() => setSearchShortcut(() => setSearchOpen(true)), []);
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active?.id]);

  if (!open) return <CollapsedBar sessions={sessions} />;

  const copy = () => {
    if (!active) return;
    const selection = selectionText(active.id);
    void copyText(selection || terminalText(active.id), selection ? t("terminal.copiedSelection") : t("terminal.copiedAll"));
  };

  return (
    <section className={`relative flex shrink-0 border-t border-white/[0.08] bg-term ${max ? "min-h-0 flex-1" : ""}`} style={max ? undefined : { height }}>
      {!max && <ResizeHandle />}
      {showRail && <GroupRail groups={groups} selected={current.id} width={railWidth} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 shrink-0 items-stretch border-b border-white/[0.06] bg-zinc-950/80">
          <div ref={tabsRef} role="tablist" className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
            {visible.map((session) => (
              <Tab key={session.id} session={session} active={session.id === active?.id} />
            ))}
            <button type="button" onClick={() => actions.openShell()} title={t("terminal.newTerminal")} className="flex shrink-0 items-center px-3 text-zinc-500 transition hover:text-white">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 border-l border-white/[0.05] px-1.5">
            {active && (
              <>
                <IconButton label={t("terminal.search")} active={searchOpen} onClick={() => setSearchOpen((v) => !v)}>
                  <Search className="h-4 w-4" />
                </IconButton>
                <IconButton label={t("terminal.copy")} onClick={copy}>
                  <Copy className="h-4 w-4" />
                </IconButton>
                <button
                  type="button"
                  onClick={() => setState({ errorsOpen: !errorsOpen })}
                  title={t("terminal.errorsTitle")}
                  className={`mx-0.5 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
                    errorsOpen ? "bg-white/[0.08] text-white" : active.errorCount ? "text-red-300 hover:bg-red-500/10" : "text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <Bug className="h-4 w-4" /> {t("terminal.errors")}
                  {active.errorCount > 0 && <span className="rounded bg-red-500/20 px-1.5 text-[10.5px] font-semibold text-red-300 tabular-nums">{active.errorCount}</span>}
                </button>
                <IconButton label={t("terminal.clear")} onClick={() => clearTerminal(active.id)}>
                  <Eraser className="h-4 w-4" />
                </IconButton>
                {active.kind !== "stack" && active.status === "running" && (
                  <IconButton label={t("terminal.stop")} onClick={() => actions.stopSession(active.id)} className="hover:!bg-red-500/15 hover:!text-red-300">
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </IconButton>
                )}
                {active.kind !== "stack" && (
                  <IconButton label={t("terminal.restart")} onClick={() => actions.restartSession(active.id)}>
                    <RotateCw className="h-4 w-4" />
                  </IconButton>
                )}
                <span className="mx-1 h-4 w-px bg-white/10" />
              </>
            )}
            {finished.length > 0 && (
              <IconButton label={t("terminal.closeFinished", { count: finished.length })} onClick={() => finished.forEach((s) => actions.closeSession(s.id))}>
                <ListX className="h-4 w-4" />
              </IconButton>
            )}
            <IconButton label={max ? t("terminal.restore") : t("terminal.maximize")} onClick={() => setState({ dockMax: !max })}>
              {max ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </IconButton>
            <IconButton label={t("terminal.hide")} onClick={() => setState({ dockOpen: false, dockMax: false })}>
              <ChevronDown className="h-4 w-4" />
            </IconButton>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <div className="relative flex min-w-0 flex-1 flex-col">
            {active ? (
              <>
                <div className="relative min-h-0 flex-1">
                  <TerminalView key={active.id} session={active} />
                  {searchOpen && <SearchBar sessionId={active.id} onClose={() => setSearchOpen(false)} />}
                </div>
                {active.status === "exited" && active.kind !== "stack" && <ExitBanner session={active} />}
              </>
            ) : (
              <EmptyState
                icon={<SquareTerminal className="h-6 w-6" />}
                title={current.kind === "all" ? t("terminal.empty.title") : t("terminal.empty.inGroup", { name: groupName(current, t) })}
                description={t("terminal.empty.description")}
                action={
                  <Button size="sm" variant="primary" onClick={() => actions.openShell()}>
                    <Plus className="h-3.5 w-3.5" /> {t("terminal.empty.open")}
                  </Button>
                }
              />
            )}
          </div>
          {errorsOpen && active && <ErrorsPanel session={active} />}
        </div>
      </div>
    </section>
  );
}
