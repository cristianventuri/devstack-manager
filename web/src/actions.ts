import { api, type ContainerAction, type ProjectAction, type StackAction } from "./api/http";
import i18n from "./i18n";
import type { Config, NewStackItem, Project, Stack, StackItem } from "./api/types";
import { confirm, getState, openDialog, openSession, pushToast, setState } from "./store";

async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    pushToast("error", err instanceof Error ? err.message : String(err));
    return undefined;
  }
}

async function openResult<T extends { sessionId?: string }>(promise: () => Promise<T>): Promise<T | undefined> {
  const result = await attempt(promise);
  if (result?.sessionId) openSession(result.sessionId);
  return result;
}

const PREFERRED_SCRIPTS = ["start:dev", "dev", "serve", "start:local", "develop", "start"];

/** Script mais provável de "subir o projeto para desenvolver". */
export function suggestScript(project: Project) {
  const names = Object.keys(project.scripts);
  return PREFERRED_SCRIPTS.find((s) => names.includes(s)) ?? names[0] ?? "";
}

export function itemTitle(item: StackItem | NewStackItem) {
  if (item.type === "script") return item.project;
  if (item.type === "container") return item.compose?.service ?? item.name;
  return item.label || i18n.t("actions.command");
}

export function isSameItem(a: StackItem | NewStackItem, b: StackItem | NewStackItem) {
  if (a.type === "script" && b.type === "script") return a.project === b.project && a.script === b.script;
  if (a.type === "container" && b.type === "container") {
    if (a.compose && b.compose) return a.compose.project === b.compose.project && a.compose.service === b.compose.service;
    return a.name === b.name;
  }
  return false;
}

function stripStatus(stack: Stack) {
  const { status: _status, ...rest } = stack;
  return rest;
}

export const actions = {
  refreshProjects: () => attempt(() => api.refreshProjects()),
  startScript: (project: string, script: string) => openResult(() => api.startScript(project, script)),
  stopScript: (project: string, script: string) => attempt(() => api.stopScript(project, script)),
  projectAction: (project: string, action: ProjectAction) => openResult(() => api.projectAction(project, action)),
  openShell: (project?: string | null) => openResult(() => api.openShell(project)),

  stopSession: (id: string) => attempt(() => api.stopSession(id)),
  restartSession: (id: string) => openResult(() => api.restartSession(id)),
  closeSession: (id: string) => attempt(() => api.closeSession(id)),
  clearErrors: (id: string) => attempt(() => api.clearErrors(id)),

  async containerAction(name: string, action: ContainerAction) {
    const result = await openResult(() => api.containerAction(name, action));
    if (result?.docker) setState({ docker: result.docker });
    return result;
  },
  removeContainer: (name: string) =>
    confirm({
      title: i18n.t("actions.removeContainer.title", { name }),
      description: i18n.t("actions.removeContainer.description"),
      confirmLabel: i18n.t("actions.removeContainer.confirm"),
      danger: true,
      onConfirm: () => actions.containerAction(name, "remove"),
    }),
  dockerAll: async (action: "start-all" | "stop-all" | "prune") => {
    const result = await attempt(() => api.dockerAll(action));
    if (result?.docker) setState({ docker: result.docker });
    if (result?.message) pushToast("success", result.message);
  },
  async refreshDocker() {
    const result = await attempt(() => api.refreshDocker());
    if (result?.docker) setState({ docker: result.docker });
  },

  stackAction: async (stack: Stack, action: StackAction, options: { force?: boolean } = {}) => {
    const ok = await attempt(() => api.stackAction(stack.id, action, options));
    if (ok && (action === "start" || action === "restart" || action === "stop")) openSession(`stack:${stack.id}`);
  },

  /** Reinicia só este item; scripts e comandos abrem o terminal do processo. */
  restartStackItem: (stack: Stack, item: StackItem) => openResult(() => api.restartStackItem(stack.id, item.id)),

  async addItem(stack: Stack, item: NewStackItem) {
    if (stack.items.some((existing) => isSameItem(existing, item))) {
      pushToast("info", i18n.t("actions.alreadyInStack", { item: itemTitle(item), stack: stack.name }));
      return stack;
    }
    const saved = await attempt(() => api.updateStack(stack.id, { items: [...stack.items, item] }));
    if (saved) pushToast("success", i18n.t("actions.addedToStack", { item: itemTitle(item), stack: stack.name }));
    return saved;
  },

  /** Cria ou atualiza um item (o diálogo de item usa para os dois casos). */
  async saveItem(stack: Stack, item: StackItem | NewStackItem) {
    if (!item.id) return actions.addItem(stack, item);
    const items = stack.items.map((existing) => (existing.id === item.id ? (item as StackItem) : existing));
    return attempt(() => api.updateStack(stack.id, { items }));
  },

  removeItem: (stack: Stack, itemId: string) =>
    attempt(() => api.updateStack(stack.id, { items: stack.items.filter((i) => i.id !== itemId) })),

  /** Reordena já na tela (arrastar fica fluido) e depois confirma no servidor. */
  reorderItems(stack: Stack, items: StackItem[]) {
    setState((s) => ({ stacks: s.stacks.map((st) => (st.id === stack.id ? { ...st, items } : st)) }));
    return attempt(() => api.updateStack(stack.id, { items }));
  },

  reorderStacks(stacks: Stack[]) {
    setState({ stacks });
    return attempt(() => api.reorderStacks(stacks.map((s) => s.id)));
  },

  async createStack(name: string, color: string) {
    return attempt(() => api.createStack({ name, color, items: [] }));
  },

  updateStack: (stack: Stack, patch: { name?: string; color?: string }) => attempt(() => api.updateStack(stack.id, patch)),

  deleteStack: (stack: Stack) =>
    confirm({
      title: i18n.t("actions.deleteStack.title", { name: stack.name }),
      description: i18n.t("actions.deleteStack.description"),
      confirmLabel: i18n.t("actions.deleteStack.confirm"),
      danger: true,
      onConfirm: () => attempt(() => api.deleteStack(stack.id)),
    }),

  dropProject(stack: Stack, projectName: string) {
    const project = getState().projects.find((p) => p.name === projectName);
    if (!project) return;
    openDialog({
      type: "stack-item",
      stackId: stack.id,
      item: { type: "script", project: project.name, script: suggestScript(project), nodeVersion: null, waitFor: null },
    });
  },

  exportStacks(stacks: Stack[], fileName = "devstack-stacks.json") {
    const blob = new Blob([JSON.stringify({ version: 1, stacks: stacks.map(stripStatus) }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  },

  async importStacks(file: File) {
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      pushToast("error", i18n.t("actions.invalidJson"));
      return;
    }
    const stacks = Array.isArray(data) ? data : (data as { stacks?: unknown } | null)?.stacks;
    const imported = await attempt(() => api.importStacks(stacks));
    if (imported) pushToast("success", i18n.t("actions.imported", { count: imported.length }));
  },

  createNvmrc: (project: string, version: string) => attempt(() => api.createNvmrc(project, version)),

  updateConfig: (patch: (config: Config) => Partial<Config>) => attempt(() => api.updateConfig(patch(getState().config))),

  async setHidden(project: Project, hidden: boolean) {
    const saved = await actions.updateConfig((c) => ({ hidden: hidden ? [...c.hidden, project.path] : c.hidden.filter((p) => p !== project.path) }));
    if (saved && hidden) pushToast("info", i18n.t("actions.hidden", { name: project.name }));
  },
};
