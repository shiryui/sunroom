import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { FolderCodeIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ProjectFavicon } from "../components/ProjectFavicon";

export function ProjectTile({ project }: { project: EnvironmentProject | null }) {
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card"
    >
      {project ? (
        <ProjectFavicon project={project} className="size-4" />
      ) : (
        <FolderCodeIcon className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

export function ThreadOrigin({
  project,
  environmentLabel,
  children,
}: {
  project: EnvironmentProject | null;
  environmentLabel: string | null;
  children: ReactNode;
}) {
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {project ? (
        <>
          <bdi className="truncate">{project.title}</bdi>
          <span aria-hidden>·</span>
        </>
      ) : null}
      {environmentLabel ? (
        <>
          <bdi className="truncate">{environmentLabel}</bdi>
          <span aria-hidden>·</span>
        </>
      ) : null}
      <span className="shrink-0 tabular-nums">{children}</span>
    </span>
  );
}
