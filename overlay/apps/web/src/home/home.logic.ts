import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  resolveThreadListRowStatus,
  resolveThreadRequest,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import * as DateTime from "effect/DateTime";

const RECENT_THREAD_COUNT = 8;

const RUNNING_STATUSES: ReadonlySet<ThreadListStatus> = new Set([
  "connecting",
  "reconnecting",
  "offline",
  "preparing",
  "working",
  "waiting",
]);

export interface HomeSections {
  readonly needsYou: ReadonlyArray<EnvironmentThreadShell>;
  readonly running: ReadonlyArray<EnvironmentThreadShell>;
  readonly recent: ReadonlyArray<EnvironmentThreadShell>;
}

export function waitingSince(thread: EnvironmentThreadShell): string {
  const request = thread.source.pendingRuntimeRequest;
  if (request) return DateTime.formatIso(request.createdAt);
  return thread.pendingUserInputAt ?? thread.latestRun?.requestedAt ?? thread.createdAt;
}

const threadIdentity = (thread: EnvironmentThreadShell) =>
  threadKey({ environmentId: thread.environmentId, threadId: thread.id });

export const needsYouCardId = (thread: EnvironmentThreadShell) =>
  `needs-you-${threadIdentity(thread)}`;

export function dayPart(now: Date): "morning" | "afternoon" | "evening" {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return "morning";
  return hour >= 12 && hour < 18 ? "afternoon" : "evening";
}

const timeOf = (iso: string | null) => (iso === null ? 0 : Date.parse(iso) || 0);

export function sortedByTime(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  timestamp: (thread: EnvironmentThreadShell) => string | null,
  direction: "oldestFirst" | "newestFirst",
) {
  const sign = direction === "oldestFirst" ? 1 : -1;
  return threads
    .map((thread) => ({ thread, time: timeOf(timestamp(thread)) }))
    .toSorted(
      (left, right) =>
        sign * (left.time - right.time) ||
        threadIdentity(left.thread).localeCompare(threadIdentity(right.thread)),
    )
    .map(({ thread }) => thread);
}

export function buildHomeSections(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly delegatedUnderParent: ReadonlySet<string>;
  readonly now: string;
  readonly recentLimit?: number;
}): HomeSections {
  const listed = filterVisibleThreadListThreads(input.threads, {
    delegatedUnderParent: input.delegatedUnderParent,
  }).filter((thread) => !effectiveSnoozed(thread, { now: input.now }));

  const needsYou: EnvironmentThreadShell[] = [];
  const running: EnvironmentThreadShell[] = [];
  const recent: EnvironmentThreadShell[] = [];
  for (const thread of listed) {
    if (resolveThreadRequest(thread) !== null) needsYou.push(thread);
    else if (RUNNING_STATUSES.has(resolveThreadListRowStatus(thread))) running.push(thread);
    else recent.push(thread);
  }

  return {
    needsYou: sortedByTime(needsYou, waitingSince, "oldestFirst"),
    running: sortedByTime(
      running,
      (thread) => thread.latestRun?.requestedAt ?? thread.createdAt,
      "newestFirst",
    ),
    recent: sortedByTime(recent, resolveThreadActivityTimestamp, "newestFirst").slice(
      0,
      input.recentLimit ?? RECENT_THREAD_COUNT,
    ),
  };
}
