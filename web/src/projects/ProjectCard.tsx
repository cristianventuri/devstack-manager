import { useDraggable } from "@dnd-kit/core";
import { ArrowDownToLine, EyeOff, FolderGit2, GitBranch, GripVertical, Hexagon, PackagePlus, Play, Plug, Square, SquareTerminal, TriangleAlert, Unplug } from "lucide-react";
import { memo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import type { Project } from "../api/types";
import { CARD_HOVER, CARD_STATUS, StatusLine, type CardStatus } from "../components/cardStatus";
import { Badge, IconButton, Spinner, StatusDot } from "../components/ui";
import { cardListeners, type DragData } from "../dnd";
import { openDialog, openSession, setState } from "../store";
import type { ProjectRuntime, ScriptRuntime } from "./runtime";

/** Destaca a parte que diferencia o projeto (a pasta pai, em nomes repetidos, fica apagada). */
function ProjectName({ name, path }: { name: string; path: string }) {
  const slash = name.lastIndexOf("/");
  const folder = name.slice(0, slash + 1);
  const base = name.slice(slash + 1);
  return (
    <h3 className="truncate text-[14px] leading-5 font-semibold" title={path}>
      {folder && <span className="font-normal text-zinc-600">{folder}</span>}
      <span className="text-zinc-50">{base}</span>
    </h3>
  );
}

function ScriptRow({ project, name, command, runtime }: { project: string; name: string; command: string; runtime?: ScriptRuntime }) {
  const { t } = useTranslation();
  const running = runtime?.running ?? false;
  return (
    <li className="group/row flex h-8 items-center gap-2 rounded-lg px-1.5 transition hover:bg-white/[0.04]">
      <button
        type="button"
        onClick={() => (running ? actions.stopScript(project, name) : actions.startScript(project, name))}
        title={running ? t("projects.stopScript", { name }) : t("projects.startScript", { name })}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition active:scale-90 ${
          running
            ? "bg-emerald-500/15 text-emerald-300 hover:bg-red-500/20 hover:text-red-300"
            : "text-zinc-500 hover:bg-brand-500/15 hover:text-brand-300"
        }`}
      >
        {running ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
      </button>
      <button
        type="button"
        disabled={!runtime}
        onClick={() => runtime && openSession(runtime.sessionId)}
        title={runtime ? t("projects.openTerminal") : command}
        className="flex min-w-0 flex-1 items-baseline gap-2 text-left disabled:cursor-default"
      >
        <span className={`shrink-0 font-mono text-[12.5px] ${running ? "text-emerald-300" : runtime?.failed ? "text-red-300" : "text-zinc-200"}`}>{name}</span>
        <span className="truncate font-mono text-[11px] text-zinc-600 group-hover/row:text-zinc-500" title={command}>
          {command}
        </span>
      </button>
      {runtime && runtime.errors > 0 && (
        <button
          type="button"
          onClick={() => setState({ activeSession: runtime.sessionId, pendingFocus: runtime.sessionId, dockOpen: true, errorsOpen: true })}
          title={t("projects.viewErrors")}
          className="rounded-md bg-red-500/15 px-1.5 text-[10.5px] font-semibold text-red-300 tabular-nums hover:bg-red-500/25"
        >
          {runtime.errors}
        </button>
      )}
      {running && <StatusDot state="running" className="mr-1" />}
      {!running && runtime?.failed && <StatusDot state="error" className="mr-1" />}
    </li>
  );
}

function CardAction({ icon, label, onClick, busy, disabled, title }: { icon: ReactNode; label: string; onClick: () => void; busy?: boolean; disabled?: boolean; title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className="flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-white active:scale-95 disabled:pointer-events-none disabled:opacity-35"
    >
      {busy ? <Spinner className="h-3.5 w-3.5 text-brand-400" /> : icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

export const ProjectCard = memo(function ProjectCard({ project, runtime }: { project: Project; runtime: ProjectRuntime }) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `project:${project.name}`,
    data: { kind: "project", name: project.name } satisfies DragData,
  });
  const scripts = Object.entries(project.scripts);
  const status: CardStatus = runtime.running > 0 ? "running" : Object.values(runtime.scripts).some((s) => s.failed) ? "failed" : "stopped";
  const style = CARD_STATUS[status];

  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...cardListeners(listeners)}
      aria-roledescription={t("projects.draggableCard")}
      className={`card group relative flex cursor-grab flex-col overflow-hidden transition duration-200 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:cursor-grabbing ${style.card} ${CARD_HOVER} ${isDragging ? "opacity-40" : ""}`}
    >
      <StatusLine status={status} />

      <header className="flex items-start gap-3 px-4 pt-4">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 transition group-hover:scale-105 ${style.icon}`}
        >
          <FolderGit2 className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <ProjectName name={project.name} path={project.path} />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge tone={style.badge} icon={<StatusDot state={style.dot} className="h-1.5 w-1.5" />}>
              {status === "running" ? t("projects.state.running", { count: runtime.running }) : t(`projects.state.${status}`)}
            </Badge>
            {project.node ? (
              <Badge tone="green" icon={<Hexagon className="h-3 w-3" />} title={t("projects.nodeFrom", { file: project.node.source })}>
                Node {project.node.value}
              </Badge>
            ) : (
              <Badge
                tone="amber"
                icon={<TriangleAlert className="h-3 w-3" />}
                title={t("projects.noNvmrcHint")}
                onClick={() => openDialog({ type: "nvmrc", project: project.name })}
              >
                {t("projects.noNvmrc")}
              </Badge>
            )}
            {project.git?.branch && (
              <Badge icon={<GitBranch className="h-3 w-3" />} title={t("projects.currentBranch", { branch: project.git.branch })} className="max-w-40">
                <span className="truncate">{project.git.branch}</span>
              </Badge>
            )}
            {project.port && (
              <Badge tone="sky" icon={<Plug className="h-3 w-3" />} title={t("projects.detectedPort")}>
                :{project.port}
              </Badge>
            )}
            {project.packageManager !== "npm" && <Badge tone="violet">{project.packageManager}</Badge>}
            {!project.hasNodeModules && (
              <Badge tone="red" title={t("projects.noModulesHint")} onClick={() => actions.projectAction(project.name, "install")}>
                {t("projects.noModules")}
              </Badge>
            )}
          </div>
        </div>
        <div className="-mt-1 -mr-1.5 flex shrink-0 items-center opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          <IconButton size="sm" label={t("projects.hide")} onClick={() => actions.setHidden(project, true)}>
            <EyeOff className="h-3.5 w-3.5" />
          </IconButton>
          <GripVertical className="h-4 w-4 text-zinc-600" aria-hidden />
        </div>
      </header>

      <ul className="mt-3 max-h-60 space-y-0.5 overflow-y-auto border-t border-white/[0.05] px-2 py-2">
        {scripts.map(([name, command]) => (
          <ScriptRow key={name} project={project.name} name={name} command={command} runtime={runtime.scripts[name]} />
        ))}
      </ul>

      <footer className="mt-auto grid grid-cols-4 gap-1 border-t border-white/[0.05] bg-white/[0.015] p-1.5">
        <CardAction
          icon={<ArrowDownToLine className="h-3.5 w-3.5" />}
          label="Pull"
          title={project.git ? t("projects.pullTitle", { branch: project.git.branch ?? "HEAD" }) : t("projects.notGit")}
          disabled={!project.git}
          busy={runtime.busy.has("pull")}
          onClick={() => actions.projectAction(project.name, "pull")}
        />
        <CardAction
          icon={<PackagePlus className="h-3.5 w-3.5" />}
          label="Install"
          title={`${project.packageManager} install`}
          busy={runtime.busy.has("install")}
          onClick={() => actions.projectAction(project.name, "install")}
        />
        <CardAction
          icon={<Unplug className="h-3.5 w-3.5" />}
          label={project.port ? `:${project.port}` : t("projects.port")}
          title={project.port ? t("projects.killPortTitle", { port: project.port }) : t("projects.portNotDetected")}
          disabled={!project.port}
          busy={runtime.busy.has("kill-port")}
          onClick={() => actions.projectAction(project.name, "kill-port")}
        />
        <CardAction
          icon={<SquareTerminal className="h-3.5 w-3.5" />}
          label="Shell"
          title={t("projects.shellTitle")}
          onClick={() => actions.projectAction(project.name, "shell")}
        />
      </footer>
    </article>
  );
});
