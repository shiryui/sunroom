import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { threadGroupIcons, threadGroups } from "@t3tools/client-runtime/state/thread-groups";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import { buildHomeSections, sortedByTime } from "./home.logic";

export interface Space {
  readonly group: ThreadGroup;
  readonly members: ReadonlyArray<EnvironmentThreadShell>;
  readonly anchors: ReadonlyArray<EnvironmentThreadShell>;
  readonly needsYou: ReadonlyArray<EnvironmentThreadShell>;
  readonly running: ReadonlyArray<EnvironmentThreadShell>;
  readonly open: ReadonlyArray<EnvironmentThreadShell>;
  readonly setAside: ReadonlyArray<EnvironmentThreadShell>;
  readonly lastActivityAt: string | null;
  readonly isFinished: boolean;
}

export function findSpaceNamed(
  spaces: ReadonlyArray<ThreadGroup>,
  name: string | null,
): ThreadGroup | undefined {
  const wanted = name?.toLowerCase();
  return spaces.find((space) => space.name.toLowerCase() === wanted);
}

const isSettled = (thread: EnvironmentThreadShell) => thread.settledOverride === "settled";

export function spacesAtRisk(spaces: ReadonlyArray<Pick<Space, "group" | "anchors">>) {
  return {
    withoutAnchor: spaces.filter(({ anchors }) => anchors.length === 0).map(({ group }) => group),
    settledAnchors: spaces.flatMap(({ anchors }) =>
      anchors.length > 0 && anchors.every(isSettled) ? anchors.slice(0, 1) : [],
    ),
  };
}

export function buildSpaces(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly anchors: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly now: string;
}): ReadonlyArray<Space> {
  const listed = filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  });
  const chatsBySpace = threadGroups(listed);
  const anchorsBySpace = threadGroups(input.anchors);
  const icons = threadGroupIcons([...listed, ...input.anchors]);
  return [...new Set([...chatsBySpace.keys(), ...anchorsBySpace.keys()])]
    .map((id): Space => {
      const anchors = anchorsBySpace.get(id) ?? [];
      const members = sortedByTime(
        chatsBySpace.get(id) ?? [],
        resolveThreadActivityTimestamp,
        "newestFirst",
      );
      const { needsYou, running, recent } = buildHomeSections({
        ...input,
        threads: members,
        recentLimit: Infinity,
      });
      const icon = icons.get(id);
      const group = (members[0] ?? anchors[0])!.group!;
      return {
        group: icon ? { ...group, icon } : group,
        members,
        anchors,
        needsYou,
        running,
        open: recent.filter((thread) => !isSettled(thread)),
        setAside: members.filter(
          (thread) =>
            effectiveSnoozed(thread, { now: input.now }) ||
            (isSettled(thread) && recent.includes(thread)),
        ),
        lastActivityAt: members[0] ? resolveThreadActivityTimestamp(members[0]) : null,
        isFinished:
          anchors.length === 0 &&
          members.length > 0 &&
          members.every(isSettled) &&
          needsYou.length + running.length === 0,
      };
    })
    .toSorted(
      (left, right) =>
        left.group.name.localeCompare(right.group.name) ||
        left.group.id.localeCompare(right.group.id),
    );
}
