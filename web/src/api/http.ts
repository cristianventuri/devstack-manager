import type { Config, DirListing, DockerState, NewStackItem, Stack, StackItem } from "./types";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body: unknown = {}): Promise<T> {
  // Sempre JSON: o servidor recusa outros content-types (proteção contra sites postando no localhost).
  const init: RequestInit = method === "GET" ? {} : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Erro ${res.status}`);
  return data as T;
}

const enc = encodeURIComponent;
type SessionRef = { sessionId: string };
type ContainerActionResult = Partial<SessionRef> & { docker?: DockerState };
type StackInput = { name?: string; color?: string; items?: (StackItem | NewStackItem)[] };

export type ProjectAction = "pull" | "install" | "kill-port" | "shell";
export type ContainerAction = "start" | "stop" | "restart" | "remove" | "logs" | "shell";
export type StackAction = "start" | "stop" | "restart" | "pull" | "install";

export const api = {
  updateConfig: (patch: Partial<Config>) => request<Config>("PUT", "/api/config", patch),
  browse: (path?: string) => request<DirListing>("GET", `/api/fs/dirs${path ? `?path=${enc(path)}` : ""}`),
  refreshProjects: () => request("POST", "/api/projects/refresh"),
  startScript: (project: string, script: string) => request<SessionRef>("POST", `/api/projects/${enc(project)}/scripts/${enc(script)}/start`),
  stopScript: (project: string, script: string) => request("POST", `/api/projects/${enc(project)}/scripts/${enc(script)}/stop`),
  projectAction: (project: string, action: ProjectAction) => request<SessionRef>("POST", `/api/projects/${enc(project)}/actions/${action}`),
  createNvmrc: (project: string, version: string) => request("POST", `/api/projects/${enc(project)}/nvmrc`, { version }),

  openShell: (project?: string | null) => request<SessionRef>("POST", "/api/sessions/shell", { project: project ?? null }),
  stopSession: (id: string) => request("POST", `/api/sessions/${enc(id)}/stop`),
  restartSession: (id: string) => request<SessionRef>("POST", `/api/sessions/${enc(id)}/restart`),
  clearErrors: (id: string) => request("POST", `/api/sessions/${enc(id)}/clear-errors`),
  closeSession: (id: string) => request("DELETE", `/api/sessions/${enc(id)}`),

  refreshDocker: () => request<{ docker: DockerState }>("POST", "/api/docker/refresh"),
  dockerAll: (action: "start-all" | "stop-all" | "prune") => request<{ message?: string; docker?: DockerState }>("POST", `/api/docker/all/${action}`),
  containerAction: (name: string, action: ContainerAction) => request<ContainerActionResult>("POST", `/api/docker/containers/${enc(name)}/${action}`),

  createStack: (data: StackInput) => request<Stack>("POST", "/api/stacks", data),
  updateStack: (id: string, patch: StackInput) => request<Stack>("PUT", `/api/stacks/${enc(id)}`, patch),
  reorderStacks: (ids: string[]) => request<Stack[]>("PUT", "/api/stacks/order", { ids }),
  deleteStack: (id: string) => request("DELETE", `/api/stacks/${enc(id)}`),
  stackAction: (id: string, action: StackAction, options: { force?: boolean } = {}) => request("POST", `/api/stacks/${enc(id)}/${action}`, options),
  restartStackItem: (id: string, itemId: string) => request<Partial<SessionRef>>("POST", `/api/stacks/${enc(id)}/items/${enc(itemId)}/restart`),
  importStacks: (stacks: unknown) => request<Stack[]>("POST", "/api/stacks/import", { stacks }),
};
