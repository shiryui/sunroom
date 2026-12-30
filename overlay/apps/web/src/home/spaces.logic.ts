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

export function buildSpaces(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly now: string;
}): ReadonlyArray<Space> {
  const listed = filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  });
  const icons = threadGroupIcons(listed);
  return [...threadGroups(listed)]
    .map(([id, threads]): Space => {
      const members = sortedByTime(threads, resolveThreadActivityTimestamp, "newestFirst");
      const { needsYou, running, recent } = buildHomeSections({
        ...input,
        threads: members,
        recentLimit: Infinity,
      });
      const icon = icons.get(id);
      const group = members[0]!.group!;
      return {
        group: icon ? { ...group, icon } : group,
        members,
        needsYou,
        running,
        open: recent.filter((thread) => !isSettled(thread)),
        setAside: members.filter(
          (thread) =>
            effectiveSnoozed(thread, { now: input.now }) ||
            (isSettled(thread) && recent.includes(thread)),
        ),
        lastActivityAt: resolveThreadActivityTimestamp(members[0]!),
        isFinished: members.every(isSettled) && needsYou.length + running.length === 0,
      };
    })
    .toSorted(
      (left, right) =>
        left.group.name.localeCompare(right.group.name) ||
        left.group.id.localeCompare(right.group.id),
    );
}
