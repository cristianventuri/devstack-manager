const KEY = "devstack_prefs";

export type View = "projects" | "docker";

export type Prefs = {
  dockOpen: boolean;
  dockHeight: number;
  view: View;
  collapsedStacks: string[];
  sidebarWidth: number;
  errorsWidth: number;
  railWidth: number;
  /** Grupo de terminais selecionado: "all", "other" ou o id de uma stack. */
  terminalGroup: string;
};

export const DEFAULT_PREFS: Prefs = {
  dockOpen: true,
  dockHeight: Math.round(window.innerHeight * 0.38),
  view: "projects",
  collapsedStacks: [],
  sidebarWidth: 356,
  errorsWidth: 460,
  railWidth: 210,
  terminalGroup: "all",
};

export const PREF_KEYS = Object.keys(DEFAULT_PREFS) as (keyof Prefs)[];

export function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // navegação privada / storage bloqueado: preferências valem só nesta aba
  }
}
