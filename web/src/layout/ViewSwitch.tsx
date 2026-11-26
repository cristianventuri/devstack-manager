import { Container, FolderGit2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Segmented } from "../components/ui";
import { setView, useStore } from "../store";

function Count({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-white/[0.06] px-1.5 text-[11px] text-zinc-400 tabular-nums">{children}</span>;
}

export function ViewSwitch() {
  const { t } = useTranslation();
  const view = useStore((s) => s.view);
  const projects = useStore((s) => s.projects);
  const containers = useStore((s) => s.docker.containers);
  const up = containers.filter((c) => c.state === "running").length;

  return (
    <Segmented
      value={view}
      onChange={setView}
      options={[
        {
          value: "projects",
          label: (
            <>
              <FolderGit2 className="h-4 w-4" /> {t("views.projects")} <Count>{projects.filter((p) => !p.hidden).length}</Count>
            </>
          ),
        },
        {
          value: "docker",
          label: (
            <>
              <Container className="h-4 w-4" /> {t("views.docker")}
              <Count>
                {up}/{containers.length}
              </Count>
            </>
          ),
        },
      ]}
    />
  );
}
