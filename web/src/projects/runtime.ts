import type { Session } from "../api/types";

export type ScriptRuntime = { sessionId: string; running: boolean; failed: boolean; errors: number };

export type ProjectRuntime = {
  scripts: Record<string, ScriptRuntime>;
  /** Ações (pull, install, kill-port) em andamento. */
  busy: Set<string>;
  running: number;
  errors: number;
};

const EMPTY: ProjectRuntime = { scripts: {}, busy: new Set(), running: 0, errors: 0 };

/** Junta as sessões por projeto: o que está rodando, o que falhou e quantos erros cada script tem. */
export function projectRuntimes(sessions: Session[]) {
  const map = new Map<string, ProjectRuntime>();
  const get = (name: string) => {
    let runtime = map.get(name);
    if (!runtime) {
      runtime = { scripts: {}, busy: new Set(), running: 0, errors: 0 };
      map.set(name, runtime);
    }
    return runtime;
  };

  for (const session of sessions) {
    const project = session.meta.project;
    if (!project) continue;
    const running = session.status === "running";
    if (session.kind === "script" && session.meta.script) {
      const runtime = get(project);
      runtime.scripts[session.meta.script] = {
        sessionId: session.id,
        running,
        failed: !running && session.exitCode !== 0 && !session.stoppedByUser,
        errors: session.errorCount,
      };
      if (running) runtime.running++;
      runtime.errors += session.errorCount;
    } else if (session.kind === "action" && session.meta.action && running) {
      get(project).busy.add(session.meta.action);
    }
  }
  return { get: (name: string) => map.get(name) ?? EMPTY };
}
