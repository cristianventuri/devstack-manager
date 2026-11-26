import type { Container, Session, Stack, StackItem } from "../api/types";

export type TerminalGroup = {
  id: string;
  kind: "all" | "stack" | "other";
  name: string;
  color: string | null;
  sessions: Session[];
  running: number;
  errors: number;
};

function containerOf(item: StackItem, containers: Container[]) {
  if (item.type !== "container") return null;
  if (item.compose) {
    const byService = containers.find((c) => c.compose?.project === item.compose!.project && c.compose?.service === item.compose!.service);
    if (byService) return byService.name;
  }
  return item.name;
}

/** Sessão pertence à stack: log/comandos dela, processos e shells dos projetos dela, logs/shell dos containers dela. */
function belongs(session: Session, stack: Stack, containers: Container[]) {
  if (session.meta.stackId === stack.id) return true;
  return stack.items.some((item) => {
    if (item.type === "script") return session.kind !== "docker" && session.meta.project === item.project;
    if (item.type === "container") return session.kind === "docker" && session.meta.container === containerOf(item, containers);
    return session.kind === "command" && session.meta.command === item.command && (session.meta.project ?? null) === item.project;
  });
}

function group(base: Omit<TerminalGroup, "running" | "errors">): TerminalGroup {
  return {
    ...base,
    running: base.sessions.filter((s) => s.status === "running" && s.kind !== "stack").length,
    errors: base.sessions.reduce((sum, s) => sum + s.errorCount, 0),
  };
}

/** Grupos do painel de terminais: Todos, uma entrada por stack com terminais abertos e Avulsos (nomes fixos traduzidos na exibição). */
export function terminalGroups(sessions: Session[], stacks: Stack[], containers: Container[]): TerminalGroup[] {
  const stackGroups = stacks
    .map((stack) => group({ id: stack.id, kind: "stack", name: stack.name, color: stack.color, sessions: sessions.filter((s) => belongs(s, stack, containers)) }))
    .filter((g) => g.sessions.length)
    // Stacks no ar primeiro.
    .sort((a, b) => Number(b.running > 0) - Number(a.running > 0));

  const grouped = new Set(stackGroups.flatMap((g) => g.sessions.map((s) => s.id)));
  const others = sessions.filter((s) => !grouped.has(s.id));

  return [
    group({ id: "all", kind: "all", name: "all", color: null, sessions }),
    ...stackGroups,
    ...(others.length ? [group({ id: "other", kind: "other", name: "other", color: null, sessions: others })] : []),
  ];
}
