import { EyeOff, FolderOpen, FolderSearch, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import type { Project } from "../api/types";
import { EmptyState, IconButton, Spinner } from "../components/ui";
import { ViewSwitch } from "../layout/ViewSwitch";
import { openDialog, setState, useStore, type Filter } from "../store";
import { ProjectCard } from "./ProjectCard";
import { projectRuntimes, type ProjectRuntime } from "./runtime";

// label = chave de tradução (projects.filter.*)
const FILTERS: { value: Filter; label: string; test: (p: Project, r: ProjectRuntime) => boolean; warn?: boolean }[] = [
  { value: "all", label: "projects.filter.all", test: () => true },
  { value: "running", label: "projects.filter.running", test: (_p, r) => r.running > 0 },
  { value: "errors", label: "projects.filter.errors", test: (_p, r) => r.errors > 0, warn: true },
  { value: "no-nvmrc", label: "projects.filter.noNvmrc", test: (p) => !p.node, warn: true },
  { value: "no-modules", label: "projects.filter.noModules", test: (p) => !p.hasNodeModules, warn: true },
];

function matches(project: Project, query: string) {
  if (!query) return true;
  const q = query.toLowerCase();
  return project.name.toLowerCase().includes(q) || Object.keys(project.scripts).some((s) => s.toLowerCase().includes(q));
}

export function ProjectsView() {
  const { t } = useTranslation();
  const allProjects = useStore((s) => s.projects);
  const roots = useStore((s) => s.config.roots);
  const sessions = useStore((s) => s.sessions);
  const filter = useStore((s) => s.filter);
  const search = useStore((s) => s.search);
  const [refreshing, setRefreshing] = useState(false);

  const projects = useMemo(() => allProjects.filter((p) => !p.hidden), [allProjects]);
  const hiddenCount = allProjects.length - projects.length;
  const runtimes = useMemo(() => projectRuntimes(sessions), [sessions]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.value, projects.filter((p) => f.test(p, runtimes.get(p.name))).length])),
    [projects, runtimes],
  );
  const active = FILTERS.find((f) => f.value === filter) ?? FILTERS[0];
  // Projetos em execução vêm primeiro; o sort é estável, então a ordem original se mantém dentro de cada grupo.
  const visible = projects
    .filter((p) => active.test(p, runtimes.get(p.name)) && matches(p, search))
    .sort((a, b) => Number(runtimes.get(b.name).running > 0) - Number(runtimes.get(a.name).running > 0));
  // Com mais de uma origem (várias pastas monitoradas ou projetos avulsos), separa os cards por origem.
  const sections = [...roots, null]
    .map((source) => ({ source, projects: visible.filter((p) => p.source === source) }))
    .filter((section) => section.projects.length);

  const refresh = async () => {
    setRefreshing(true);
    await actions.refreshProjects();
    setRefreshing(false);
  };

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-6 pt-5 pb-2">
        <ViewSwitch />
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => {
            const selected = filter === f.value;
            const count = counts[f.value];
            if (f.value !== "all" && !count && !selected) return null;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setState({ filter: selected && f.value !== "all" ? "all" : f.value })}
                className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ring-inset transition ${
                  selected
                    ? "bg-brand-500/15 text-brand-200 ring-brand-500/35"
                    : f.warn
                      ? "text-amber-200/80 ring-amber-500/20 hover:bg-amber-500/10"
                      : "text-zinc-400 ring-white/[0.08] hover:bg-white/[0.05] hover:text-zinc-200"
                }`}
              >
                {t(f.label)}
                <span className="text-[10.5px] opacity-70 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-xs text-zinc-500 xl:inline">{t("projects.dragHint")}</span>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => openDialog({ type: "settings", tab: "visibility" })}
              title={t("projects.hiddenTitle")}
              className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs text-zinc-400 ring-1 ring-white/[0.08] transition ring-inset hover:bg-white/[0.05] hover:text-zinc-200"
            >
              <EyeOff className="h-3.5 w-3.5" /> {t("projects.hiddenCount", { count: hiddenCount })}
            </button>
          )}
          <IconButton label={t("projects.reload")} onClick={refresh} disabled={refreshing}>
            {refreshing ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
          </IconButton>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-8">
        {visible.length ? (
          <div className="space-y-7">
            {sections.map(({ source, projects: list }) => (
              <section key={source ?? "_extra"}>
                {sections.length > 1 && (
                  <h2 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-zinc-300">
                    <FolderOpen className="h-4 w-4 text-zinc-500" />
                    {source ? source.split("/").filter(Boolean).pop() : t("projects.extraSection")}
                    {source && <span className="truncate font-mono text-[11px] font-normal text-zinc-600">{source}</span>}
                    <span className="text-xs font-normal text-zinc-500 tabular-nums">{list.length}</span>
                  </h2>
                )}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-4">
                  {list.map((project) => (
                    <ProjectCard key={project.path} project={project} runtime={runtimes.get(project.name)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<FolderSearch className="h-6 w-6" />}
            title={t("projects.emptyTitle")}
            description={search ? t("projects.emptySearch", { search }) : t("projects.emptyFilter")}
          />
        )}
      </div>
    </>
  );
}
