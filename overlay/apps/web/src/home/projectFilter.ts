import {
  pickableProjectGroups,
  type ProjectGroupingSettings,
  resolveScratchProjectScopeKey,
} from "@t3tools/client-runtime/state/project-grouping";

import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";

interface ProjectFilterInput {
  readonly groups: ReadonlyArray<SidebarProjectSnapshot>;
  readonly hiddenKeys: ReadonlyArray<string>;
  readonly settings?: ProjectGroupingSettings;
}

function findKeyedProjectGroup(
  key: string,
  { groups, settings }: Pick<ProjectFilterInput, "groups" | "settings">,
): SidebarProjectSnapshot | undefined {
  return (
    groups.find((group) => group.projectKey === key) ??
    groups.find(
      (group) =>
        group.isScratch &&
        resolveScratchProjectScopeKey(key, group.memberProjects, settings) === group.projectKey,
    )
  );
}

export function withProjectShown(input: ProjectFilterInput, projectKey: string): string[] {
  return input.hiddenKeys.filter(
    (key) => findKeyedProjectGroup(key, input)?.projectKey !== projectKey,
  );
}

const NO_PROJECT_FILTER = {
  hiddenProjectKeys: new Set<string>() as ReadonlySet<string>,
  shownProjectGroups: [] as readonly SidebarProjectSnapshot[],
  shownProjectRefs: [] as readonly SidebarProjectSnapshot["memberProjectRefs"][number][],
  scopedProjectKeys: null as ReadonlySet<string> | null,
};

export function resolveProjectFilter(input: ProjectFilterInput): typeof NO_PROJECT_FILTER {
  const hiddenProjectKeys = new Set(
    input.hiddenKeys.flatMap((key) => findKeyedProjectGroup(key, input)?.projectKey ?? []),
  );
  const isShown = (group: SidebarProjectSnapshot) => !hiddenProjectKeys.has(group.projectKey);
  const listed = pickableProjectGroups(input.groups);
  if (listed.every(isShown)) return NO_PROJECT_FILTER;
  const shownProjectRefs = input.groups.filter(isShown).flatMap((group) => group.memberProjectRefs);
  return {
    hiddenProjectKeys,
    shownProjectGroups: listed.filter(isShown),
    shownProjectRefs,
    scopedProjectKeys: new Set(
      shownProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`),
    ),
  };
}

export function withProjectToggled(input: ProjectFilterInput, projectKey: string): string[] {
  const isHidden = resolveProjectFilter(input).hiddenProjectKeys.has(projectKey);
  const hiddenKeys = isHidden
    ? withProjectShown(input, projectKey)
    : [...input.hiddenKeys, projectKey];
  const stillFilters = resolveProjectFilter({ ...input, hiddenKeys }).scopedProjectKeys !== null;
  return stillFilters
    ? hiddenKeys
    : hiddenKeys.filter((key) => findKeyedProjectGroup(key, input) === undefined);
}
