import { useDraggable } from "@dnd-kit/core";
import { Boxes, Clock, Container as ContainerIcon, Eraser, GripVertical, Layers, Play, RefreshCw, RotateCw, ScrollText, Square, SquareTerminal, Trash2, TriangleAlert } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { actions } from "../actions";
import type { ContainerAction } from "../api/http";
import type { Container } from "../api/types";
import { CARD_HOVER, CARD_STATUS, StatusLine, type CardStatus } from "../components/cardStatus";
import { Badge, Button, EmptyState, IconButton, Spinner, StatusDot } from "../components/ui";
import { cardListeners, type DragData } from "../dnd";
import { ViewSwitch } from "../layout/ViewSwitch";
import { confirm, useStore } from "../store";

// Códigos de saída de uma parada normal: 0, Ctrl+C (130), SIGKILL/SIGTERM do `docker stop` (137/143).
const NORMAL_EXIT = new Set([0, 130, 137, 143]);

/** Estado visual e rótulo (chave de tradução) do container. */
function containerStatus(container: Container): { status: CardStatus; label: string; code?: number } {
  switch (container.state) {
    case "running":
      return { status: "running", label: "docker.state.running" };
    case "restarting":
    case "paused":
      return { status: "transition", label: `docker.state.${container.state}` };
    case "dead":
      return { status: "failed", label: "docker.state.dead" };
  }
  const code = Number(container.status.match(/Exited \((\d+)\)/)?.[1] ?? 0);
  return NORMAL_EXIT.has(code) ? { status: "stopped", label: "docker.state.exited" } : { status: "failed", label: "docker.state.exitedCode", code };
}

/** "0.0.0.0:9000->9000/tcp, [::]:9000->9000/tcp" -> [":9000→9000"] (só portas publicadas, sem repetir IPv4/IPv6). */
function publishedPorts(ports: string) {
  const found = new Set<string>();
  for (const match of ports.matchAll(/:(\d+)->(\d+)\/(tcp|udp)/g)) {
    found.add(match[1] === match[2] ? `:${match[1]}` : `:${match[1]}→${match[2]}`);
  }
  return [...found];
}

const ContainerCard = memo(function ContainerCard({ container }: { container: Container }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `container:${container.name}`,
    data: { kind: "container", container } satisfies DragData,
  });
  const [pending, setPending] = useState<ContainerAction | null>(null);
  const running = container.state === "running";
  const { t } = useTranslation();
  const state = containerStatus(container);
  const style = CARD_STATUS[state.status];
  const ports = publishedPorts(container.ports);

  const run = async (action: ContainerAction) => {
    setPending(action);
    await actions.containerAction(container.name, action);
    setPending(null);
  };

  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...cardListeners(listeners)}
      className={`card group relative flex cursor-grab flex-col overflow-hidden p-4 transition duration-200 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:cursor-grabbing ${style.card} ${CARD_HOVER} ${isDragging ? "opacity-40" : ""}`}
    >
      <StatusLine status={state.status} />
      <div className="flex items-start gap-3">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 transition group-hover:scale-105 ${style.icon}`}>
          <ContainerIcon className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold text-zinc-50">{container.compose?.service ?? container.name}</h3>
          <p className="truncate font-mono text-[11px] text-zinc-500" title={container.name}>
            {container.name}
          </p>
        </div>
        <Badge tone={style.badge} icon={<StatusDot state={style.dot} className="h-1.5 w-1.5" />} title={container.status}>
          {t(state.label, { code: state.code })}
        </Badge>
        <GripVertical className="mt-1 h-4 w-4 shrink-0 text-zinc-600 opacity-0 transition group-hover:opacity-100" aria-hidden />
      </div>

      <div className="mt-3 mb-3.5 space-y-1.5 text-[11.5px] text-zinc-400">
        <div className="flex items-center gap-1.5" title={container.image}>
          <Layers className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
          <span className="truncate font-mono">{container.image}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
          <span className="truncate">{container.status}</span>
        </div>
        {ports.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {ports.map((port) => (
              <Badge key={port} tone="sky">
                {port}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <footer
        className="mt-auto flex items-center gap-1 border-t border-white/[0.05] pt-3"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {running ? (
          <Button size="xs" onClick={() => run("stop")} disabled={!!pending}>
            {pending === "stop" ? <Spinner className="h-3 w-3" /> : <Square className="h-3 w-3 fill-current" />} {t("docker.stop")}
          </Button>
        ) : (
          <Button size="xs" variant="success" onClick={() => run("start")} disabled={!!pending}>
            {pending === "start" ? <Spinner className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />} {t("docker.start")}
          </Button>
        )}
        <IconButton size="sm" label={t("docker.restart")} onClick={() => run("restart")} disabled={!!pending}>
          {pending === "restart" ? <Spinner className="h-3.5 w-3.5" /> : <RotateCw className="h-3.5 w-3.5" />}
        </IconButton>
        <IconButton size="sm" label={t("docker.logs")} onClick={() => run("logs")}>
          <ScrollText className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton size="sm" label={t("docker.shell")} onClick={() => run("shell")} disabled={!running}>
          <SquareTerminal className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton size="sm" label={t("docker.remove")} onClick={() => actions.removeContainer(container.name)} className="ml-auto hover:!bg-red-500/15 hover:!text-red-300">
          <Trash2 className="h-3.5 w-3.5" />
        </IconButton>
      </footer>
    </article>
  );
});

export function DockerView() {
  const { t } = useTranslation();
  const docker = useStore((s) => s.docker);
  const search = useStore((s) => s.search);
  const [busy, setBusy] = useState<string | null>(null);

  const groups = useMemo(() => {
    const q = search.toLowerCase();
    const visible = docker.containers.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q) || c.compose?.service.toLowerCase().includes(q),
    );
    const byProject = new Map<string, Container[]>();
    for (const c of visible) {
      const key = c.compose?.project ?? "";
      byProject.set(key, [...(byProject.get(key) ?? []), c]);
    }
    return [...byProject.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  }, [docker.containers, search]);

  const global = async (action: "start-all" | "stop-all" | "prune") => {
    setBusy(action);
    await actions.dockerAll(action);
    setBusy(null);
  };

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-6 pt-5 pb-2">
        <ViewSwitch />
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" onClick={() => global("start-all")} disabled={!!busy}>
            {busy === "start-all" ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {t("docker.startAll")}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              confirm({ title: t("docker.stopAllConfirm"), description: t("docker.stopAllDescription"), confirmLabel: t("docker.stopAll"), danger: true, onConfirm: () => global("stop-all") })
            }
            disabled={!!busy}
          >
            {busy === "stop-all" ? <Spinner className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />} {t("docker.stopAll")}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              confirm({ title: t("docker.pruneConfirm"), description: t("docker.pruneDescription"), confirmLabel: t("docker.prune"), danger: true, onConfirm: () => global("prune") })
            }
            disabled={!!busy}
          >
            <Eraser className="h-3.5 w-3.5" /> {t("docker.prune")}
          </Button>
          <IconButton label={t("docker.refresh")} onClick={() => actions.refreshDocker()}>
            <RefreshCw className="h-4 w-4" />
          </IconButton>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-8">
        {!docker.ok ? (
          <EmptyState icon={<TriangleAlert className="h-6 w-6" />} title={t("docker.unavailable")} description={docker.error} />
        ) : !docker.loaded ? (
          <div className="flex justify-center p-10 text-zinc-500">
            <Spinner className="h-5 w-5" />
          </div>
        ) : groups.length === 0 ? (
          <EmptyState icon={<Boxes className="h-6 w-6" />} title={t("docker.emptyTitle")} description={search ? t("docker.emptySearch", { search }) : t("docker.emptyDescription")} />
        ) : (
          <div className="space-y-7">
            {groups.map(([project, containers]) => {
              const up = containers.filter((c) => c.state === "running").length;
              return (
                <section key={project || "_"}>
                  <h2 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-zinc-300">
                    <Boxes className="h-4 w-4 text-zinc-500" />
                    {project || t("docker.standalone")}
                    <span className="text-xs font-normal text-zinc-500 tabular-nums">
                      {t("docker.groupRunning", { up, total: containers.length })}
                    </span>
                  </h2>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(400px,1fr))] gap-4">
                    {containers.map((c) => (
                      <ContainerCard key={c.id} container={c} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
