import { scopedProjectKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { Link } from "@tanstack/react-router";
import { msg, T, useMessages } from "gt-react";
import type { ReactNode } from "react";

import { RelativeTimeLabel } from "../components/sidebar/SidebarThreadRow";
import { cn } from "../lib/utils";
import { useProjects } from "../state/entities";
import { useEnvironments } from "../state/environments";
import { textDirection } from "../textDirection";
import { buildThreadRouteParams } from "../threadRoutes";
import { projectKeyOf } from "./projectOptions";
import { ProjectTile, ThreadOrigin } from "./ThreadOrigin";

export function useThreadOrigins() {
  const projects = useProjects();
  const { environments } = useEnvironments();
  const projectByKey = new Map(projects.map((project) => [projectKeyOf(project), project]));
  const labelByEnvironment = new Map(
    environments.map((environment) => [environment.environmentId, environment.label]),
  );
  return (thread: EnvironmentThreadShell) => ({
    project: projectByKey.get(scopedProjectKey(thread)) ?? null,
    environmentLabel:
      environments.length > 1 ? (labelByEnvironment.get(thread.environmentId) ?? null) : null,
  });
}

const STATUS_LABELS = {
  connecting: msg("Connecting"),
  reconnecting: msg("Reconnecting"),
  offline: msg("Offline"),
  preparing: msg("Starting"),
  working: msg("Working"),
  waiting: msg("Waiting"),
  failed: msg("Failed"),
  limited: msg("Usage limit reached"),
} as const satisfies Partial<Record<ThreadListStatus, unknown>>;

function isLabelledStatus(status: ThreadListStatus): status is keyof typeof STATUS_LABELS {
  return Object.hasOwn(STATUS_LABELS, status);
}

function ThreadStatusLabel({ thread }: { thread: EnvironmentThreadShell }) {
  const messages = useMessages();
  const status = resolveThreadListRowStatus(thread);
  if (isLabelledStatus(status)) {
    return (
      <span
        className={cn(
          "shrink-0 text-xs",
          status === "failed" || status === "limited"
            ? "text-destructive-foreground"
            : "text-muted-foreground",
        )}
      >
        {messages(STATUS_LABELS[status])}
      </span>
    );
  }
  if (!hasUnseenCompletion(thread)) return null;
  return (
    <span className="shrink-0 text-xs font-medium text-primary">
      <T>New reply</T>
    </span>
  );
}

export function ThreadRow({
  thread,
  project,
  environmentLabel,
  timestamp,
}: {
  thread: EnvironmentThreadShell;
  project: EnvironmentProject | null;
  environmentLabel: string | null;
  timestamp: string | null;
}) {
  return (
    <li>
      <Link
        to="/$environmentId/$threadId"
        params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
        className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-1.5 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ProjectTile project={project} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm" dir={textDirection(thread.title)}>
            {thread.title}
          </span>
          <ThreadOrigin project={project} environmentLabel={environmentLabel}>
            <RelativeTimeLabel timestamp={timestamp} />
          </ThreadOrigin>
        </span>
        <ThreadStatusLabel thread={thread} />
      </Link>
    </li>
  );
}

export function ThreadSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm text-muted-foreground">{title}</h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  );
}
