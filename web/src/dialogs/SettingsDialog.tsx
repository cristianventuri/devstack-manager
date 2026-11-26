import { ArrowUp, Folder, FolderGit2, FolderOpen, FolderPlus, Monitor, Moon, Plus, Search, Settings, Sun, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import { api } from "../api/http";
import type { DirListing, Project } from "../api/types";
import { applyTheme, changeLocale, type Theme } from "../appearance";
import { Badge, Button, Dialog, IconButton, Segmented, Spinner, Switch } from "../components/ui";
import type { Locale } from "../i18n";
import { closeDialog, useStore, type SettingsTab } from "../store";

const basename = (p: string) => p.split("/").filter(Boolean).pop() ?? p;

// Nome de cada idioma escrito nele mesmo (não se traduz).
const LANGUAGES: { value: Locale; label: string }[] = [
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
];

/** Navegador de pastas do servidor: escolher uma pasta para monitorar ou um projeto avulso. */
function FolderPicker({ mode, start, onPick, onCancel }: { mode: "root" | "project"; start: string; onPick: (path: string) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [listing, setListing] = useState<DirListing | null>(null);
  const [input, setInput] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (path: string) => {
    setLoading(true);
    try {
      const next = await api.browse(path);
      setListing(next);
      setInput(next.path);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setLoading(false);
  };

  useEffect(() => {
    void load(start);
  }, [start]);

  const projectsHere = listing?.dirs.filter((d) => d.isProject).length ?? 0;
  const canPick = listing && (mode === "root" || listing.isProject);

  return (
    <div className="mt-3 animate-fade-up overflow-hidden rounded-xl bg-zinc-950/70 ring-1 ring-white/[0.08]">
      <div className="flex items-center gap-2 border-b border-white/[0.06] p-2">
        <IconButton label={t("settings.picker.up")} disabled={!listing?.parent} onClick={() => listing?.parent && load(listing.parent)}>
          <ArrowUp className="h-4 w-4" />
        </IconButton>
        <input
          className="input h-8 min-h-8 font-mono text-xs"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void load(input);
            }
          }}
          aria-label={t("settings.picker.path")}
        />
        {loading && <Spinner className="h-4 w-4 text-zinc-500" />}
      </div>
      {error && <p className="px-3 py-2 text-xs text-red-300">{error}</p>}
      <ul className="max-h-60 overflow-y-auto p-1">
        {listing?.dirs.map((dir) => (
          <li key={dir.path} className="flex items-center gap-1 rounded-lg pr-1 hover:bg-white/[0.04]">
            <button type="button" onClick={() => load(dir.path)} className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] text-zinc-200">
              {dir.isProject ? <FolderGit2 className="h-4 w-4 shrink-0 text-brand-400" /> : <Folder className="h-4 w-4 shrink-0 text-zinc-500" />}
              <span className="truncate">{dir.name}</span>
              {dir.isProject && <Badge tone="brand">{t("settings.picker.project")}</Badge>}
            </button>
            {mode === "project" && dir.isProject && (
              <Button size="xs" variant="primary" onClick={() => onPick(dir.path)}>
                {t("settings.picker.add")}
              </Button>
            )}
          </li>
        ))}
        {listing && !listing.dirs.length && <li className="px-3 py-3 text-xs text-zinc-500">{t("settings.picker.noSubfolders")}</li>}
      </ul>
      <div className="flex items-center gap-3 border-t border-white/[0.06] bg-white/[0.02] px-3 py-2">
        <span className="text-xs text-zinc-500">
          {mode === "root"
            ? t("settings.picker.projectsHere", { count: projectsHere })
            : listing?.isProject
              ? t("settings.picker.isProject")
              : t("settings.picker.enterProject")}
        </span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" variant="primary" disabled={!canPick} onClick={() => listing && onPick(listing.path)}>
            {mode === "root" ? t("settings.picker.watchFolder") : t("settings.picker.addProject")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
      <p className="mt-0.5 mb-3 text-xs text-zinc-500">{description}</p>
      {children}
    </section>
  );
}

function PathRow({ icon, title, path, detail, onRemove, removeLabel }: { icon: ReactNode; title: string; path: string; detail?: ReactNode; onRemove: () => void; removeLabel: string }) {
  return (
    <li className="flex items-center gap-3 rounded-xl bg-white/[0.02] px-3 py-2.5 ring-1 ring-white/[0.06]">
      <span className="text-zinc-400">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-zinc-100">{title}</p>
        <p className="truncate font-mono text-[11px] text-zinc-500" title={path}>
          {path}
        </p>
      </div>
      {detail}
      <IconButton size="sm" label={removeLabel} onClick={onRemove} className="hover:!bg-red-500/15 hover:!text-red-300">
        <X className="h-3.5 w-3.5" />
      </IconButton>
    </li>
  );
}

function GeneralTab() {
  const { t, i18n } = useTranslation();
  const theme = useStore((s) => s.theme);
  return (
    <div className="space-y-7">
      <Section title={t("settings.general.theme")} description={t("settings.general.themeDescription")}>
        <Segmented<Theme>
          value={theme}
          onChange={applyTheme}
          options={[
            { value: "dark", label: (<><Moon className="h-4 w-4" /> {t("settings.general.dark")}</>) },
            { value: "light", label: (<><Sun className="h-4 w-4" /> {t("settings.general.light")}</>) },
            { value: "system", label: (<><Monitor className="h-4 w-4" /> {t("settings.general.system")}</>) },
          ]}
        />
      </Section>
      <Section title={t("settings.general.language")} description={t("settings.general.languageDescription")}>
        <Segmented<Locale> value={i18n.language as Locale} onChange={(locale) => void changeLocale(locale)} options={LANGUAGES} />
      </Section>
    </div>
  );
}

function FoldersTab() {
  const { t } = useTranslation();
  const config = useStore((s) => s.config);
  const projects = useStore((s) => s.projects);
  const baseDir = useStore((s) => s.rootDir);
  const [picker, setPicker] = useState<"root" | "project" | null>(null);

  const pick = async (path: string) => {
    const saved =
      picker === "root"
        ? await actions.updateConfig((c) => ({ roots: [...c.roots, path] }))
        : await actions.updateConfig((c) => ({ extraProjects: [...c.extraProjects, path] }));
    if (saved) setPicker(null);
  };

  return (
    <div className="space-y-7">
      <Section title={t("settings.folders.title")} description={t("settings.folders.description")}>
        <ul className="space-y-2">
          {config.roots.map((root) => (
            <PathRow
              key={root}
              icon={<FolderOpen className="h-4 w-4" />}
              title={basename(root)}
              path={root}
              detail={<Badge>{t("settings.folders.projectCount", { count: projects.filter((p) => p.source === root).length })}</Badge>}
              removeLabel={t("settings.folders.remove")}
              onRemove={() => actions.updateConfig((c) => ({ roots: c.roots.filter((r) => r !== root) }))}
            />
          ))}
          {!config.roots.length && <li className="text-xs text-amber-300">{t("settings.folders.none")}</li>}
        </ul>
        {picker === "root" ? (
          <FolderPicker mode="root" start={config.roots.at(-1) ?? baseDir} onPick={pick} onCancel={() => setPicker(null)} />
        ) : (
          <Button size="sm" className="mt-3" onClick={() => setPicker("root")}>
            <FolderPlus className="h-3.5 w-3.5" /> {t("settings.folders.add")}
          </Button>
        )}
      </Section>

      <Section title={t("settings.extra.title")} description={t("settings.extra.description")}>
        <ul className="space-y-2">
          {config.extraProjects.map((dir) => (
            <PathRow
              key={dir}
              icon={<FolderGit2 className="h-4 w-4" />}
              title={projects.find((p) => p.path === dir)?.name ?? basename(dir)}
              path={dir}
              removeLabel={t("settings.extra.remove")}
              onRemove={() => actions.updateConfig((c) => ({ extraProjects: c.extraProjects.filter((p) => p !== dir) }))}
            />
          ))}
          {!config.extraProjects.length && <li className="text-xs text-zinc-500">{t("settings.extra.none")}</li>}
        </ul>
        {picker === "project" ? (
          <FolderPicker mode="project" start={baseDir} onPick={pick} onCancel={() => setPicker(null)} />
        ) : (
          <Button size="sm" className="mt-3" onClick={() => setPicker("project")}>
            <Plus className="h-3.5 w-3.5" /> {t("settings.extra.add")}
          </Button>
        )}
      </Section>
    </div>
  );
}

function VisibilityTab() {
  const { t } = useTranslation();
  const projects = useStore((s) => s.projects);
  const [query, setQuery] = useState("");
  const hidden = projects.filter((p) => p.hidden);
  const list = useMemo(() => {
    const q = query.toLowerCase();
    return projects.filter((p) => !q || p.name.toLowerCase().includes(q) || p.path.toLowerCase().includes(q));
  }, [projects, query]);

  const toggle = (project: Project, visible: boolean) => actions.setHidden(project, !visible);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input className="input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("settings.visibility.filter")} autoFocus />
        </div>
        {hidden.length > 0 && (
          <Button size="sm" onClick={() => actions.updateConfig(() => ({ hidden: [] }))}>
            {t("settings.visibility.showAll", { count: hidden.length })}
          </Button>
        )}
      </div>
      <ul className="space-y-1">
        {list.map((project) => (
          <li key={project.path} className={`flex items-center gap-3 rounded-lg px-3 py-2 transition hover:bg-white/[0.03] ${project.hidden ? "opacity-60" : ""}`}>
            <FolderGit2 className={`h-4 w-4 shrink-0 ${project.hidden ? "text-zinc-600" : "text-brand-400"}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-zinc-100">{project.name}</p>
              <p className="truncate font-mono text-[11px] text-zinc-500">{project.path}</p>
            </div>
            <span className="text-[11px] text-zinc-500">{project.hidden ? t("settings.visibility.hidden") : t("settings.visibility.visible")}</span>
            <Switch
              checked={!project.hidden}
              onChange={(visible) => toggle(project, visible)}
              label={project.hidden ? t("settings.visibility.show", { name: project.name }) : t("settings.visibility.hide", { name: project.name })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SettingsDialog({ initialTab = "general" }: { initialTab?: SettingsTab }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const hiddenCount = useStore((s) => s.projects.filter((p) => p.hidden).length);
  return (
    <Dialog
      open
      size="xl"
      onClose={closeDialog}
      title={t("settings.title")}
      description={t("settings.description")}
      icon={<Settings className="h-5 w-5" />}
      footer={<Button onClick={closeDialog}>{t("common.close")}</Button>}
    >
      <div className="mb-5">
        <Segmented<SettingsTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "general", label: t("settings.tabs.general") },
            { value: "folders", label: t("settings.tabs.folders") },
            { value: "visibility", label: hiddenCount ? t("settings.tabs.visibilityHidden", { count: hiddenCount }) : t("settings.tabs.visibility") },
          ]}
        />
      </div>
      {tab === "general" ? <GeneralTab /> : tab === "folders" ? <FoldersTab /> : <VisibilityTab />}
    </Dialog>
  );
}
