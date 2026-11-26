import { Activity, Bug, Container, Layers, RotateCw, Search, Settings, SquareTerminal, WifiOff, X } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import { Button, IconButton } from "../components/ui";
import { openDialog, setState, useStore } from "../store";

function SearchBox() {
  const { t } = useTranslation();
  const search = useStore((s) => s.search);
  const view = useStore((s) => s.view);
  return (
    <div className="group relative w-full max-w-xl">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500 transition group-focus-within:text-brand-400" />
      <input
        id="global-search"
        value={search}
        onChange={(e) => setState({ search: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setState({ search: "" });
            e.currentTarget.blur();
          }
        }}
        placeholder={view === "projects" ? t("topbar.searchProjects") : t("topbar.searchDocker")}
        className="h-9 w-full rounded-xl border border-white/[0.07] bg-white/[0.03] pr-16 pl-9 text-sm text-zinc-100 transition outline-none placeholder:text-zinc-500 hover:border-white/15 focus:border-brand-400/60 focus:bg-zinc-900 focus:ring-4 focus:ring-brand-500/10"
      />
      <div className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1">
        {search ? (
          <button type="button" onClick={() => setState({ search: "" })} className="rounded p-0.5 text-zinc-500 hover:text-white" aria-label={t("topbar.clearSearch")}>
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <>
            <kbd className="kbd">Ctrl</kbd>
            <kbd className="kbd">K</kbd>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ icon, children, tone, onClick, title }: { icon: ReactNode; children: ReactNode; tone: string; onClick?: () => void; title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ring-1 ring-inset transition hover:brightness-125 ${tone}`}
    >
      {icon}
      {children}
    </button>
  );
}

export function TopBar() {
  const { t } = useTranslation();
  const config = useStore((s) => s.config);
  const projects = useStore((s) => s.projects);
  const connected = useStore((s) => s.connected);
  const outdated = useStore((s) => s.serverOutdated);
  const sessions = useStore((s) => s.sessions);
  const docker = useStore((s) => s.docker);
  const sidebarWidth = useStore((s) => s.sidebarWidth);

  const { running, errors, firstWithErrors } = useMemo(() => {
    const live = sessions.filter((s) => s.kind !== "stack");
    return {
      running: live.filter((s) => s.status === "running").length,
      errors: live.reduce((sum, s) => sum + s.errorCount, 0),
      firstWithErrors: live.find((s) => s.errorCount > 0)?.id ?? null,
    };
  }, [sessions]);
  const containersUp = docker.containers.filter((c) => c.state === "running").length;
  const visibleProjects = projects.filter((p) => !p.hidden).length;

  return (
    <header className="relative z-10 flex h-14 shrink-0 items-center gap-6 border-b border-white/[0.06] bg-zinc-950/70 px-4 backdrop-blur-xl">
      {/* Mesma largura da lateral: a busca começa alinhada com os cards. */}
      <div style={{ width: sidebarWidth - 16 }} className="flex shrink-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-500/25 ring-1 ring-white/20">
          <Layers className="h-[18px] w-[18px] text-on-accent" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-semibold tracking-tight text-white">
            DevStack <span className="text-brand-400">Manager</span>
          </div>
          {/* As pastas vêm das configurações: o resumo leva até elas. */}
          <button
            type="button"
            onClick={() => openDialog({ type: "settings", tab: "folders" })}
            title={config.roots.join("\n") || t("topbar.noFolders")}
            className="block max-w-full truncate text-left text-[11px] text-zinc-500 transition hover:text-brand-400"
          >
            {t("topbar.folders", { count: config.roots.length })} · {t("topbar.projects", { count: visibleProjects })}
          </button>
        </div>
      </div>

      <SearchBox />

      <div className="ml-auto flex items-center gap-2">
        {outdated && connected && (
          <span
            title={t("topbar.outdatedHint")}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 text-xs font-medium text-amber-200 ring-1 ring-amber-500/30"
          >
            <RotateCw className="h-3.5 w-3.5" /> {t("topbar.outdated")}
          </span>
        )}
        {!connected && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-500/10 px-2.5 text-xs font-medium text-red-300 ring-1 ring-red-500/25">
            <WifiOff className="h-3.5 w-3.5" /> {t("topbar.reconnecting")}
          </span>
        )}
        <Stat
          icon={<Activity className="h-3.5 w-3.5" />}
          tone={running ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/20" : "bg-white/[0.03] text-zinc-400 ring-white/[0.07]"}
          title={t("topbar.runningTitle")}
          onClick={() => setState({ dockOpen: true })}
        >
          {t("topbar.running", { count: running })}
        </Stat>
        {errors > 0 && (
          <Stat
            icon={<Bug className="h-3.5 w-3.5" />}
            tone="bg-red-500/10 text-red-300 ring-red-500/25"
            title={t("topbar.errorsTitle")}
            onClick={() => setState({ dockOpen: true, errorsOpen: true, activeSession: firstWithErrors, pendingFocus: firstWithErrors })}
          >
            {t("topbar.errors", { count: errors })}
          </Stat>
        )}
        <Stat
          icon={<Container className="h-3.5 w-3.5" />}
          tone="bg-white/[0.03] text-zinc-300 ring-white/[0.07]"
          title={t("topbar.containersTitle")}
          onClick={() => setState({ view: "docker" })}
        >
          {containersUp}/{docker.containers.length}
        </Stat>
        <Button size="sm" variant="primary" onClick={() => actions.openShell()} title={t("topbar.terminalTitle")}>
          <SquareTerminal className="h-3.5 w-3.5" /> {t("topbar.terminal")}
        </Button>
        <IconButton label={t("topbar.settings")} onClick={() => openDialog({ type: "settings" })}>
          <Settings className="h-4 w-4" />
        </IconButton>
      </div>
    </header>
  );
}
