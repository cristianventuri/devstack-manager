export type Project = {
  name: string;
  path: string;
  /** Pasta monitorada de onde veio (null = projeto avulso). */
  source: string | null;
  hidden: boolean;
  scripts: Record<string, string>;
  node: { value: string; source: string } | null;
  enginesNode: string | null;
  suggestedNode: string;
  packageManager: "npm" | "yarn" | "pnpm";
  hasLockfile: boolean;
  hasNodeModules: boolean;
  git: { branch: string | null } | null;
  port: number | null;
};

export type SessionKind = "script" | "action" | "shell" | "docker" | "command" | "stack";

export type Session = {
  id: string;
  kind: SessionKind;
  title: string;
  cwd: string;
  status: "running" | "exited";
  exitCode: number | null;
  startedAt: number;
  endedAt: number | null;
  errorCount: number;
  stoppedByUser: boolean;
  interactive: boolean;
  meta: { project?: string | null; script?: string; action?: string; container?: string; stackId?: string; command?: string };
};

export type ErrorBlock = {
  id: number;
  at: number;
  lastAt: number;
  count: number;
  context: string[];
  lines: string[];
};

export type Compose = { project: string; service: string; workingDir: string | null; configFiles: string[] };

export type Container = {
  id: string;
  name: string;
  image: string;
  state: string;
  status: string;
  ports: string;
  compose: Compose | null;
};

export type DockerState = { ok: boolean; error: string | null; loaded: boolean; containers: Container[] };

export type WaitFor = { type: "port"; port: number; timeoutSec: number } | { type: "log"; text: string; timeoutSec: number } | null;

export type StackItem =
  /** nodeVersion: usada quando o projeto não tem .nvmrc/.node-version (null = Node padrão da máquina). */
  | { id: string; type: "script"; project: string; script: string; nodeVersion: string | null; waitFor: WaitFor }
  | { id: string; type: "container"; name: string; compose: Compose | null; waitFor: WaitFor }
  | { id: string; type: "command"; label: string; project: string | null; command: string; waitFor: WaitFor };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Item ainda sem id: o servidor gera ao salvar. */
export type NewStackItem = DistributiveOmit<StackItem, "id"> & { id?: string };

export type ItemState = "running" | "stopped" | "starting" | "waiting" | "error" | "missing" | "idle" | "done";
export type StackState = "running" | "partial" | "stopped" | "starting" | "stopping" | "error";

export type StackStatus = {
  state: StackState;
  /** Iniciada por você e ainda não parada: segura os itens compartilhados com outras stacks. */
  active: boolean;
  running: number;
  /** Itens de script rodando com outro script do mesmo projeto: itemId -> script em execução. */
  via: Record<string, string>;
  /** itemId -> ids das outras stacks que têm o mesmo projeto/container/comando. */
  shared: Record<string, string[]>;
  total: number;
  items: Record<string, ItemState>;
  error: string | null;
  current: string | null;
};

export type Stack = { id: string; name: string; color: string; items: StackItem[]; status: StackStatus };

export type Config = { roots: string[]; extraProjects: string[]; hidden: string[] };

export type DirListing = {
  path: string;
  parent: string | null;
  isProject: boolean;
  dirs: { name: string; path: string; isProject: boolean }[];
};

export type Snapshot = {
  /** Ausente em servidores anteriores a esta versão. */
  server?: { startedAt: number; outdated: boolean };
  rootDir: string;
  config: Config;
  projects: Project[];
  sessions: Session[];
  docker: DockerState;
  stacks: Stack[];
};

export type ServerMessage =
  | { type: "hello"; state: Snapshot }
  | { type: "sessions"; sessions: Session[] }
  | { type: "projects"; projects: Project[] }
  | { type: "config"; config: Config }
  | { type: "docker"; docker: DockerState }
  | { type: "stacks"; stacks: Stack[] }
  | { type: "toast"; level: ToastLevel; message: string }
  | { type: "replay"; id: string; data: string; errors: ErrorBlock[] }
  | { type: "data"; id: string; data: string }
  | { type: "errors"; id: string; errors: ErrorBlock[] };

export type ToastLevel = "success" | "error" | "info";
