import { useSyncExternalStore } from "react";
import type { Config, DockerState, ErrorBlock, NewStackItem, Project, Session, Stack, StackItem, ToastLevel } from "./api/types";
import { loadPrefs, PREF_KEYS, savePrefs, type Prefs, type View } from "./prefs";

export type Filter = "all" | "running" | "errors" | "no-nvmrc" | "no-modules";
export type SettingsTab = "general" | "folders" | "visibility";
export type Toast = { id: number; level: ToastLevel; message: string };

/** O que fazer depois de criar uma stack a partir de um "soltar aqui para criar stack". */
export type AfterCreate = { kind: "project"; project: string } | { kind: "item"; item: NewStackItem };

export type DialogState =
  | null
  | { type: "stack-form"; stack?: Stack; after?: AfterCreate }
  | { type: "stack-item"; stackId: string; item: StackItem | NewStackItem }
  | { type: "nvmrc"; project: string }
  | { type: "settings"; tab?: SettingsTab }
  | {
      type: "confirm";
      title: string;
      description?: string;
      confirmLabel: string;
      danger?: boolean;
      onConfirm: () => unknown;
    };

type State = Prefs & {
  theme: "dark" | "light" | "system";
  connected: boolean;
  loaded: boolean;
  /** O servidor em execução é mais antigo que esta interface: precisa reiniciar o devstack. */
  serverOutdated: boolean;
  rootDir: string;
  config: Config;
  projects: Project[];
  sessions: Session[];
  docker: DockerState;
  stacks: Stack[];
  errors: Record<string, ErrorBlock[]>;
  toasts: Toast[];
  activeSession: string | null;
  /** Sessão aberta por uma ação (iniciar script, stack...): o painel troca para um grupo que a contenha. */
  pendingFocus: string | null;
  dockMax: boolean;
  errorsOpen: boolean;
  filter: Filter;
  search: string;
  dialog: DialogState;
};

let state: State = {
  ...loadPrefs(),
  theme: readTheme(),
  connected: false,
  loaded: false,
  serverOutdated: false,
  rootDir: "",
  config: { roots: [], extraProjects: [], hidden: [] },
  projects: [],
  sessions: [],
  docker: { ok: true, error: null, loaded: false, containers: [] },
  stacks: [],
  errors: {},
  toasts: [],
  activeSession: null,
  pendingFocus: null,
  dockMax: false,
  errorsOpen: false,
  filter: "all",
  search: "",
  dialog: null,
};

const listeners = new Set<() => void>();

function readTheme(): State["theme"] {
  try {
    const value = localStorage.getItem("devstack_theme");
    return value === "light" || value === "system" ? value : "dark";
  } catch {
    return "dark";
  }
}

export function getState() {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const prev = state;
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  if (PREF_KEYS.some((k) => prev[k] !== state[k])) {
    savePrefs(Object.fromEntries(PREF_KEYS.map((k) => [k, state[k]])) as Prefs);
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** O seletor deve devolver um valor já existente no estado (ou primitivo), não um objeto novo a cada chamada. */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

let toastSeq = 0;
export function pushToast(level: ToastLevel, message: string) {
  const id = ++toastSeq;
  setState((s) => ({ toasts: [...s.toasts.slice(-4), { id, level, message }] }));
  setTimeout(() => dismissToast(id), level === "error" ? 7000 : 4000);
}

export function dismissToast(id: number) {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export function openSession(id: string) {
  setState({ activeSession: id, pendingFocus: id, dockOpen: true });
}

export function openDialog(dialog: NonNullable<DialogState>) {
  setState({ dialog });
}

export function closeDialog() {
  setState({ dialog: null });
}

export function confirm(options: Omit<Extract<DialogState, { type: "confirm" }>, "type">) {
  openDialog({ type: "confirm", ...options });
}

export function setView(view: View) {
  setState({ view });
}
