import { Container, FolderGit2, Hexagon, Layers, Pipette, Terminal, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Trans, useTranslation } from "react-i18next";
import { actions } from "../actions";
import type { NewStackItem, Stack, StackItem, WaitFor } from "../api/types";
import { Badge, Button, Dialog, Segmented } from "../components/ui";
import { closeDialog, getState, useStore, type AfterCreate, type DialogState } from "../store";
import { SettingsDialog } from "./SettingsDialog";

export const STACK_COLORS = ["#ff5622", "#ef4444", "#f59e0b", "#eab308", "#84cc16", "#10b981", "#14b8a6", "#06b6d4", "#0ea5e9", "#6366f1", "#8b5cf6", "#ec4899"];
const HEX = /^#[0-9a-f]{6}$/i;
const CODE = { code: <code className="text-zinc-200" /> };

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-zinc-300">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1.5 text-[11.5px] leading-4 text-zinc-500">{hint}</p>}
    </label>
  );
}

/** Cores sugeridas + qualquer cor (seletor nativo com espectro completo ou hex digitado). */
function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { t } = useTranslation();
  const [hex, setHex] = useState(value);
  useEffect(() => setHex(value), [value]);
  const custom = !STACK_COLORS.includes(value.toLowerCase());
  const ring = (color: string) => `0 0 0 2px var(--color-zinc-900), 0 0 0 4px ${color}`;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2.5">
      {STACK_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={t("dialogs.stackForm.colorOption", { color: c })}
          aria-pressed={value.toLowerCase() === c}
          style={{ background: c, boxShadow: value.toLowerCase() === c ? ring(c) : undefined }}
          className={`h-7 w-7 rounded-full transition ${value.toLowerCase() === c ? "scale-110" : "opacity-75 hover:scale-105 hover:opacity-100"}`}
        />
      ))}
      <label
        title={t("dialogs.stackForm.customColor")}
        style={custom ? { background: value, boxShadow: ring(value) } : { background: "conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #ec4899, #ef4444)" }}
        className={`relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition hover:scale-105 ${custom ? "scale-110" : ""}`}
      >
        <Pipette className="h-3.5 w-3.5 text-on-accent drop-shadow" />
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("dialogs.stackForm.customColor")}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      <input
        className="input h-8 min-h-8 w-24 font-mono text-xs uppercase"
        value={hex}
        maxLength={7}
        aria-label={t("dialogs.stackForm.hex")}
        onChange={(e) => {
          const next = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
          setHex(next);
          if (HEX.test(next)) onChange(next.toLowerCase());
        }}
      />
    </div>
  );
}

function StackFormDialog({ stack, after }: { stack?: Stack; after?: AfterCreate }) {
  const { t } = useTranslation();
  const stacks = useStore((s) => s.stacks);
  const [name, setName] = useState(stack?.name ?? "");
  const [color, setColor] = useState(stack?.color ?? STACK_COLORS[stacks.length % STACK_COLORS.length]);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    if (stack) {
      const saved = await actions.updateStack(stack, { name: name.trim(), color });
      setSaving(false);
      if (saved) closeDialog();
      return;
    }
    const created = await actions.createStack(name.trim(), color);
    setSaving(false);
    if (!created) return;
    closeDialog();
    // Veio de "soltar para criar stack": já adiciona o que foi arrastado.
    if (after?.kind === "project") actions.dropProject(created, after.project);
    else if (after?.kind === "item") actions.addItem(created, after.item);
  };

  return (
    <Dialog
      open
      onClose={closeDialog}
      title={stack ? t("dialogs.stackForm.editTitle") : t("dialogs.stackForm.newTitle")}
      description={stack ? undefined : t("dialogs.stackForm.description")}
      icon={<Layers className="h-5 w-5" />}
      footer={
        <>
          <Button onClick={closeDialog}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit" form="stack-form" disabled={!name.trim() || saving}>
            {stack ? t("common.save") : t("dialogs.stackForm.create")}
          </Button>
        </>
      }
    >
      <form id="stack-form" onSubmit={submit} className="space-y-5">
        <Field label={t("dialogs.stackForm.name")}>
          <input className="input" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t("dialogs.stackForm.namePlaceholder")} />
        </Field>
        <div>
          <span className="text-xs font-medium text-zinc-300">{t("dialogs.stackForm.color")}</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <div className="overflow-hidden rounded-xl bg-zinc-950/60 ring-1 ring-white/[0.06]">
          <div className="h-[3px]" style={{ background: `linear-gradient(90deg, ${color}, ${color}10)` }} />
          <div className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{name.trim() || t("dialogs.stackForm.namePreview")}</p>
              <p className="text-[11.5px] text-zinc-500">{t("dialogs.stackForm.preview")}</p>
            </div>
            <span className="h-8 w-8 rounded-full" style={{ background: color, boxShadow: `0 8px 24px -6px ${color}80` }} />
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function WaitForEditor({ value, onChange, defaultPort, isCommand }: { value: WaitFor; onChange: (w: WaitFor) => void; defaultPort: number | null; isCommand: boolean }) {
  const { t } = useTranslation();
  const type = value?.type ?? "none";
  const timeout = value?.timeoutSec ?? 120;
  return (
    <div className="rounded-xl bg-white/[0.02] p-3.5 ring-1 ring-white/[0.06]">
      <p className="mb-2.5 text-xs font-medium text-zinc-300">{t("dialogs.wait.title")}</p>
      <Segmented
        size="sm"
        value={type}
        onChange={(next) =>
          onChange(
            next === "none"
              ? null
              : next === "port"
                ? { type: "port", port: defaultPort ?? 3000, timeoutSec: timeout }
                : { type: "log", text: "", timeoutSec: timeout },
          )
        }
        options={[
          { value: "none", label: isCommand ? t("dialogs.wait.untilExit") : t("dialogs.wait.none") },
          { value: "port", label: t("dialogs.wait.port") },
          { value: "log", label: t("dialogs.wait.log") },
        ]}
      />
      <p className="mt-2 text-[11.5px] text-zinc-500">{type === "none" && isCommand ? t("dialogs.wait.hintCommand") : t(`dialogs.wait.hint.${type}`)}</p>
      {value && (
        <div className="mt-3 grid grid-cols-[1fr_110px] gap-3">
          {value.type === "port" ? (
            <Field label={t("dialogs.wait.portLabel")}>
              <input className="input font-mono" type="number" min={1} max={65535} value={value.port || ""} onChange={(e) => onChange({ ...value, port: Number(e.target.value) })} />
            </Field>
          ) : (
            <Field label={t("dialogs.wait.textLabel")}>
              <input
                className="input font-mono"
                value={value.text}
                onChange={(e) => onChange({ ...value, text: e.target.value })}
                placeholder={t("dialogs.wait.textPlaceholder")}
              />
            </Field>
          )}
          <Field label={t("dialogs.wait.timeout")}>
            <input className="input font-mono" type="number" min={5} max={1800} value={timeout} onChange={(e) => onChange({ ...value, timeoutSec: Number(e.target.value) || 120 })} />
          </Field>
        </div>
      )}
    </div>
  );
}

function ScriptPicker({ project, value, onChange }: { project: string; value: string; onChange: (script: string) => void }) {
  const { t } = useTranslation();
  const proj = useStore((s) => s.projects).find((p) => p.name === project);
  const listRef = useRef<HTMLDivElement>(null);

  // O script sugerido costuma estar no meio da lista: já abre mostrando ele.
  // Próximo frame: o <dialog> só abre (showModal) depois dos efeitos dos filhos.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      const selected = list?.querySelector("input:checked")?.closest("label");
      if (list && selected) list.scrollTop = selected.offsetTop - list.clientHeight / 2 + selected.clientHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  if (!proj) return <p className="text-sm text-amber-300">{t("dialogs.item.projectMissing", { project })}</p>;
  return (
    <div ref={listRef} className="relative max-h-64 space-y-1 overflow-y-auto rounded-xl bg-zinc-950/50 p-1.5 ring-1 ring-white/[0.06]">
      {Object.entries(proj.scripts).map(([name, command]) => (
        <label
          key={name}
          className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition ${value === name ? "bg-brand-500/10 ring-1 ring-brand-500/30" : "hover:bg-white/[0.04]"}`}
        >
          <input type="radio" name="script" checked={value === name} onChange={() => onChange(name)} className="accent-brand-500" />
          <span className="min-w-0 flex-1">
            <span className={`block font-mono text-[12.5px] ${value === name ? "text-brand-200" : "text-zinc-200"}`}>{name}</span>
            <span className="block truncate font-mono text-[11px] text-zinc-500" title={command}>
              {command}
            </span>
          </span>
        </label>
      ))}
    </div>
  );
}

function isValid(item: StackItem | NewStackItem) {
  const wait = item.waitFor;
  if (wait?.type === "port" && !(wait.port > 0 && wait.port < 65536)) return false;
  if (wait?.type === "log" && !wait.text.trim()) return false;
  if (item.type === "script") return Boolean(item.script);
  if (item.type === "command") return Boolean(item.label.trim() && item.command.trim());
  return true;
}

function StackItemDialog({ stackId, item }: { stackId: string; item: StackItem | NewStackItem }) {
  const { t } = useTranslation();
  const stack = useStore((s) => s.stacks).find((s) => s.id === stackId);
  const projects = useStore((s) => s.projects);
  const [draft, setDraft] = useState(item);
  const [saving, setSaving] = useState(false);
  if (!stack) return null;

  const isNew = !item.id;
  const patch = (p: Partial<NewStackItem>) => setDraft((d) => ({ ...d, ...p }) as typeof d);
  const project = draft.type === "script" ? projects.find((p) => p.name === draft.project) : null;
  const container = draft.type === "container" ? getState().docker.containers.find((c) => c.name === draft.name) : null;
  const containerPort = container?.ports.match(/:(\d+)->/)?.[1];
  const defaultPort = project?.port ?? (containerPort ? Number(containerPort) : null);

  const { title, icon } =
    draft.type === "script"
      ? { title: t(isNew ? "dialogs.item.add" : "dialogs.item.edit", { name: draft.project }), icon: <FolderGit2 className="h-5 w-5" /> }
      : draft.type === "container"
        ? { title: t(isNew ? "dialogs.item.add" : "dialogs.item.edit", { name: draft.compose?.service ?? draft.name }), icon: <Container className="h-5 w-5" /> }
        : { title: isNew ? t("dialogs.item.newCommand") : t("dialogs.item.edit", { name: draft.label }), icon: <Terminal className="h-5 w-5" /> };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValid(draft)) return;
    setSaving(true);
    const trimmed = draft.type === "command" ? { ...draft, label: draft.label.trim(), command: draft.command.trim() } : draft;
    const saved = await actions.saveItem(stack, trimmed);
    setSaving(false);
    if (saved) closeDialog();
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={closeDialog}
      title={title}
      description={
        <span className="inline-flex items-center gap-1.5">
          {t("dialogs.item.stack")} <span className="h-2 w-2 rounded-full" style={{ background: stack.color }} /> <span className="text-zinc-200">{stack.name}</span>
        </span>
      }
      icon={icon}
      footer={
        <>
          <Button onClick={closeDialog}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit" form="item-form" disabled={!isValid(draft) || saving}>
            {isNew ? t("dialogs.item.addToStack") : t("common.save")}
          </Button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} className="space-y-4">
        {draft.type === "script" && (
          <>
            <Field label={t("dialogs.item.whichScript")}>
              <ScriptPicker project={draft.project} value={draft.script} onChange={(script) => patch({ script })} />
            </Field>
            {project && !project.node && (
              <Field label={t("dialogs.item.nodeVersion")} hint={t("dialogs.item.nodeVersionHint")}>
                <input
                  className="input font-mono"
                  value={draft.nodeVersion ?? ""}
                  onChange={(e) => patch({ nodeVersion: e.target.value.trim() || null })}
                  placeholder={t("dialogs.item.nodeVersionPlaceholder", { version: project.suggestedNode })}
                />
              </Field>
            )}
            {project && !project.node && !draft.nodeVersion && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200 ring-1 ring-amber-500/20">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("dialogs.item.noNvmrc")}
              </p>
            )}
          </>
        )}

        {draft.type === "container" && (
          <div className="rounded-xl bg-white/[0.02] px-3.5 py-3 text-xs leading-5 text-zinc-400 ring-1 ring-white/[0.06]">
            {draft.compose ? (
              <Trans i18nKey="dialogs.item.composeHint" values={{ service: draft.compose.service, project: draft.compose.project }} components={CODE} />
            ) : (
              <Trans i18nKey="dialogs.item.startHint" values={{ name: draft.name }} components={CODE} />
            )}
            <br />
            <Trans i18nKey="dialogs.item.stopHint" components={CODE} />
          </div>
        )}

        {draft.type === "command" && (
          <>
            <Field label={t("dialogs.item.commandName")}>
              <input
                className="input"
                autoFocus
                value={draft.label}
                maxLength={60}
                onChange={(e) => patch({ label: e.target.value })}
                placeholder={t("dialogs.item.commandNamePlaceholder")}
              />
            </Field>
            <Field label={t("dialogs.item.folder")} hint={t("dialogs.item.folderHint")}>
              <select className="input" value={draft.project ?? ""} onChange={(e) => patch({ project: e.target.value || null })}>
                <option value="">{t("dialogs.item.baseFolder")}</option>
                {projects.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("dialogs.item.command")}>
              <textarea
                className="input min-h-20 resize-y py-2 font-mono text-[12.5px]"
                value={draft.command}
                onChange={(e) => patch({ command: e.target.value })}
                placeholder="npx prisma generate"
              />
            </Field>
          </>
        )}

        <WaitForEditor value={draft.waitFor} onChange={(waitFor) => patch({ waitFor })} defaultPort={defaultPort} isCommand={draft.type === "command"} />
      </form>
    </Dialog>
  );
}

function NvmrcDialog({ projectName }: { projectName: string }) {
  const { t } = useTranslation();
  const project = useStore((s) => s.projects).find((p) => p.name === projectName);
  const [version, setVersion] = useState(project?.suggestedNode ?? "");
  const [saving, setSaving] = useState(false);
  if (!project) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const ok = await actions.createNvmrc(project.name, version.trim());
    setSaving(false);
    if (ok) closeDialog();
  };

  return (
    <Dialog
      open
      onClose={closeDialog}
      title={t("dialogs.nvmrc.title")}
      tone="warning"
      icon={<Hexagon className="h-5 w-5" />}
      description={<Trans i18nKey="dialogs.nvmrc.description" values={{ name: project.name }} components={{ strong: <span className="text-zinc-200" /> }} />}
      footer={
        <>
          <Button onClick={closeDialog}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit" form="nvmrc-form" disabled={!version.trim() || saving}>
            {t("dialogs.nvmrc.create")}
          </Button>
        </>
      }
    >
      <form id="nvmrc-form" onSubmit={submit} className="space-y-3">
        {project.enginesNode && (
          <p className="rounded-lg bg-white/[0.03] px-3 py-2 text-xs text-zinc-400 ring-1 ring-white/[0.06]">
            <Trans i18nKey="dialogs.nvmrc.engines" values={{ engines: project.enginesNode }} components={CODE} />
          </p>
        )}
        <Field label={t("dialogs.nvmrc.version")} hint={t("dialogs.nvmrc.hint", { path: project.path })}>
          <input className="input font-mono" autoFocus value={version} onChange={(e) => setVersion(e.target.value)} placeholder="22" />
        </Field>
        <div className="flex gap-1.5">
          {["18", "20", "22", "24"].map((v) => (
            <Badge key={v} tone={version === v ? "brand" : "neutral"} onClick={() => setVersion(v)}>
              Node {v}
            </Badge>
          ))}
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ dialog }: { dialog: Extract<DialogState, { type: "confirm" }> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onClose={closeDialog}
      title={dialog.title}
      description={dialog.description}
      tone={dialog.danger ? "danger" : "default"}
      icon={<TriangleAlert className="h-5 w-5" />}
      footer={
        <>
          <Button onClick={closeDialog}>{t("common.cancel")}</Button>
          <Button
            variant={dialog.danger ? "danger" : "primary"}
            disabled={busy}
            autoFocus
            onClick={async () => {
              setBusy(true);
              closeDialog();
              await dialog.onConfirm();
            }}
          >
            {dialog.confirmLabel}
          </Button>
        </>
      }
    />
  );
}

export function Dialogs() {
  const dialog = useStore((s) => s.dialog);
  if (!dialog) return null;
  switch (dialog.type) {
    case "stack-form":
      return <StackFormDialog key={dialog.stack?.id ?? "new"} stack={dialog.stack} after={dialog.after} />;
    case "stack-item":
      return <StackItemDialog key={dialog.item.id ?? "new"} stackId={dialog.stackId} item={dialog.item} />;
    case "nvmrc":
      return <NvmrcDialog projectName={dialog.project} />;
    case "confirm":
      return <ConfirmDialog dialog={dialog} />;
    case "settings":
      return <SettingsDialog initialTab={dialog.tab} />;
  }
}
