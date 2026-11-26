import type { Config, Project, ServerMessage, Session, Stack } from "./api/types";
import { sendPrefsToServer } from "./appearance";
import { getState, pushToast, setState } from "./store";
import { disposeMissing, replayTerminal, resubscribeAll, writeTerminal } from "./terminal/terminals";

// activeSession não é corrigido aqui: a sessão recém-aberta pode chegar depois da resposta da API.
// O painel cai para a última aba quando a ativa não existe.
function applySessions(sessions: Session[]) {
  const ids = new Set(sessions.map((s) => s.id));
  disposeMissing(ids);
  const { errors } = getState();
  setState({
    sessions,
    errors: Object.fromEntries(Object.entries(errors).filter(([id]) => ids.has(id))),
  });
}

// Um servidor antigo (ainda não reiniciado após atualizar) não manda os campos novos: preenche os padrões.
const EMPTY_CONFIG: Config = { roots: [], extraProjects: [], hidden: [] };
const normalizeStacks = (stacks: Stack[]) =>
  stacks.map((s) => ({
    ...s,
    status: { ...s.status, via: s.status.via ?? {}, shared: s.status.shared ?? {}, active: s.status.active ?? s.status.running > 0 },
  }));
const normalizeProjects = (projects: Project[]) => projects.map((p) => ({ ...p, source: p.source ?? null, hidden: p.hidden ?? false }));

/** Aplica no estado local cada mensagem do servidor. */
export function handleServerMessage(msg: ServerMessage) {
  switch (msg.type) {
    case "hello": {
      const { server, rootDir, config, projects, docker, stacks, sessions } = msg.state;
      setState({
        loaded: true,
        serverOutdated: !server || server.outdated,
        rootDir,
        config: config ?? EMPTY_CONFIG,
        projects: normalizeProjects(projects),
        docker,
        stacks: normalizeStacks(stacks),
      });
      applySessions(sessions);
      resubscribeAll();
      sendPrefsToServer();
      break;
    }
    case "sessions":
      applySessions(msg.sessions);
      break;
    case "projects":
      setState({ projects: normalizeProjects(msg.projects) });
      break;
    case "config":
      setState({ config: msg.config });
      break;
    case "docker":
      setState({ docker: msg.docker });
      break;
    case "stacks":
      setState({ stacks: normalizeStacks(msg.stacks) });
      break;
    case "toast":
      pushToast(msg.level, msg.message);
      break;
    case "replay":
      replayTerminal(msg.id, msg.data);
      setState((s) => ({ errors: { ...s.errors, [msg.id]: msg.errors } }));
      break;
    case "data":
      writeTerminal(msg.id, msg.data);
      break;
    case "errors":
      setState((s) => ({ errors: { ...s.errors, [msg.id]: msg.errors } }));
      break;
  }
}

export function handleConnection(connected: boolean) {
  setState({ connected });
}
