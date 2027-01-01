import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

type ProjectName = Pick<EnvironmentProject, "environmentId" | "id" | "title">;

export const projectKeyOf = (project: Pick<ProjectName, "environmentId" | "id">) =>
  `${project.environmentId}:${project.id}`;

export const isOpenProject = (
  project: Pick<EnvironmentProject, "archivedAt" | "environmentId">,
  connectedEnvironmentIds: ReadonlyArray<EnvironmentId>,
) => project.archivedAt == null && connectedEnvironmentIds.includes(project.environmentId);

export function projectOptions(
  projects: ReadonlyArray<ProjectName>,
  environments: ReadonlyArray<{ readonly environmentId: EnvironmentId; readonly label: string }>,
) {
  const machines = new Map(environments.map(({ environmentId, label }) => [environmentId, label]));
  return projects.map((project) => {
    const machine = environments.length > 1 ? machines.get(project.environmentId) : undefined;
    return {
      value: projectKeyOf(project),
      label: machine ? `${project.title} · ${machine}` : project.title,
    };
  });
}
