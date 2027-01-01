import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { readNewThreadProjectRef } from "../lib/newThreadProject";
import { appAtomRegistry } from "../rpc/atomRegistry";
import {
  readEnvironmentThreadGroupsEnabled,
  readProjects,
  readThreadShells,
} from "../state/entities";
import { environmentSummaries } from "../state/presentation";
import { sanitizeStringArray, useUiStateStore } from "../uiStateStore";
import { sortedByTime } from "./home.logic";
import { isOpenProject, projectKeyOf } from "./projectOptions";

export const NO_SPACE = "no-space";

type Grouped = { readonly group?: ThreadGroup | null | undefined };

const spaceKeyOf = (item: Grouped) => item.group?.id ?? NO_SPACE;

export interface SpaceFilter {
  readonly hiddenKeys: ReadonlySet<string>;
  readonly shownSpaces: ReadonlyArray<ThreadGroup>;
  readonly showsLoose: boolean;
}

interface HiddenSpaces {
  readonly hiddenKeys: ReadonlyArray<string>;
}

export function parseHiddenSpaces(saved: unknown): HiddenSpaces {
  const isRecord = typeof saved === "object" && saved !== null && "hiddenKeys" in saved;
  return { hiddenKeys: sanitizeStringArray(isRecord ? saved.hiddenKeys : undefined) };
}

export const useHiddenSpacesStore = create<HiddenSpaces>()(
  persist((): HiddenSpaces => ({ hiddenKeys: [] }), {
    name: "t3code:home:sidebar-hidden-spaces",
    merge: parseHiddenSpaces,
  }),
);

export const setHiddenSpaces = (hiddenKeys: Iterable<string>) =>
  useHiddenSpacesStore.setState({ hiddenKeys: [...hiddenKeys] });

export const isSpaceHidden = (item: Grouped, filter: SpaceFilter | null) =>
  filter !== null && filter.hiddenKeys.has(spaceKeyOf(item));

export function resolveSpaceFilter(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  hiddenKeys: ReadonlyArray<string>,
): SpaceFilter | null {
  if (hiddenKeys.length === 0) return null;
  const hidden = new Set(hiddenKeys);
  const shown = new Map<string, ThreadGroup>();
  let hidesAny = hidden.has(NO_SPACE);
  for (const thread of threads) {
    if (thread.archivedAt !== null) continue;
    if (hidden.has(spaceKeyOf(thread))) hidesAny = true;
    else if (thread.group && !shown.get(thread.group.id)?.icon) {
      shown.set(thread.group.id, thread.group);
    }
  }
  return hidesAny
    ? { hiddenKeys: hidden, shownSpaces: [...shown.values()], showsLoose: !hidden.has(NO_SPACE) }
    : null;
}

export function withThreadShown(filter: SpaceFilter, thread: Grouped): ReadonlySet<string> {
  const hiddenKeys = new Set(filter.hiddenKeys);
  hiddenKeys.delete(spaceKeyOf(thread));
  return hiddenKeys;
}

export function findShownProjectRefs(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  filter: SpaceFilter,
): ReadonlyArray<ScopedProjectRef> {
  return [
    ...new Map(
      threads
        .filter((thread) => !isSpaceHidden(thread, filter))
        .map((thread) => [
          scopedProjectKey(thread),
          scopeProjectRef(thread.environmentId, thread.projectId),
        ]),
    ).values(),
  ];
}

type Viewed =
  | (Grouped & { readonly environmentId: string; readonly projectId: string })
  | null
  | undefined;

function readShownMachineThreads() {
  const { sidebarExcludedEnvironmentIds } = useUiStateStore.getState();
  return readThreadShells().filter(
    (thread) => !sidebarExcludedEnvironmentIds.includes(thread.environmentId),
  );
}

export function readNewChatSpace(viewed: Viewed): ThreadGroup | null {
  const filter = resolveSpaceFilter(
    readShownMachineThreads(),
    useHiddenSpacesStore.getState().hiddenKeys,
  );
  if (filter === null || filter.showsLoose) return null;
  const { shownSpaces } = filter;
  if (shownSpaces.length === 1) return shownSpaces[0]!;
  return shownSpaces.find((space) => space.id === viewed?.group?.id) ?? null;
}

function readSpaceProjectRef(space: ThreadGroup, viewed: Viewed): ScopedProjectRef | null {
  const connected = appAtomRegistry.get(environmentSummaries.connectedEnvironmentIdsAtom);
  const projectKeys = new Set(
    readProjects()
      .filter(
        (project) =>
          isOpenProject(project, connected) &&
          readEnvironmentThreadGroupsEnabled(project.environmentId),
      )
      .map(projectKeyOf),
  );
  const members = sortedByTime(
    readShownMachineThreads().filter(
      (thread) =>
        thread.archivedAt === null &&
        thread.group?.id === space.id &&
        projectKeys.has(scopedProjectKey(thread)),
    ),
    resolveThreadActivityTimestamp,
    "newestFirst",
  );
  const target =
    members.find(
      (thread) =>
        thread.projectId === viewed?.projectId && thread.environmentId === viewed.environmentId,
    ) ?? members[0];
  return target ? scopeProjectRef(target.environmentId, target.projectId) : null;
}

export function readNewChatTarget(
  scopedProjectRef: ScopedProjectRef | null,
  space: ThreadGroup | null,
  viewed: Viewed,
): [ScopedProjectRef, { group: ThreadGroup }?] | null {
  const projectRef = scopedProjectRef ?? (space && readSpaceProjectRef(space, viewed));
  if (!projectRef) return null;
  const target = readNewThreadProjectRef(projectRef);
  return space ? [target, { group: space }] : [target];
}
