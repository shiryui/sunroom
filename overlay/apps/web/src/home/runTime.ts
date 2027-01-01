import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  resolveThreadWorkingStartedAt,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { environmentThreadShells } from "../state/threads";

const MAX_REMEMBERED_CHATS = 200;

interface RunStart {
  readonly runId: string;
  readonly startedAt: string;
}

interface RunStarts {
  readonly starts: Readonly<Record<string, RunStart>>;
}

type TimedThread = Pick<EnvironmentThreadShell, "environmentId" | "id" | "latestRun" | "runtime">;

const keyOf = (thread: Pick<TimedThread, "environmentId" | "id">) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

const isRunStart = (value: unknown): value is RunStart =>
  typeof value === "object" &&
  value !== null &&
  "runId" in value &&
  typeof value.runId === "string" &&
  "startedAt" in value &&
  typeof value.startedAt === "string" &&
  Number.isFinite(Date.parse(value.startedAt));

export function parseRunStarts(saved: unknown): RunStarts {
  const starts =
    typeof saved === "object" && saved !== null && "starts" in saved ? saved.starts : null;
  return {
    starts:
      typeof starts === "object" && starts !== null
        ? Object.fromEntries(
            Object.entries(starts).filter((entry): entry is [string, RunStart] =>
              isRunStart(entry[1]),
            ),
          )
        : {},
  };
}

export const useRunStartsStore = create<RunStarts>()(
  persist((): RunStarts => ({ starts: {} }), {
    name: "t3code:home:run-starts",
    merge: parseRunStarts,
  }),
);

export function withRunningStarts(
  starts: RunStarts["starts"],
  threads: ReadonlyArray<TimedThread>,
): RunStarts["starts"] {
  const changed = new Map<string, RunStart>();
  for (const thread of threads) {
    const run = thread.latestRun;
    if (!run || run.completedAt !== null || run.runId !== thread.runtime?.activeRunId) continue;
    const startedAt = resolveThreadWorkingStartedAt(thread);
    if (startedAt === null) continue;
    const key = keyOf(thread);
    const known = starts[key];
    if (known?.runId === run.runId && known.startedAt === startedAt) continue;
    changed.set(key, { runId: run.runId, startedAt });
  }
  if (changed.size === 0) return starts;
  return Object.fromEntries(
    [...Object.entries(starts).filter(([key]) => !changed.has(key)), ...changed].slice(
      -MAX_REMEMBERED_CHATS,
    ),
  );
}

export function resolveRunTotalMs(
  run: TimedThread["latestRun"],
  start: RunStart | undefined,
): number | null {
  if (!run?.completedAt || start?.runId !== run.runId) return null;
  const totalMs = Date.parse(run.completedAt) - Date.parse(start.startedAt);
  return totalMs >= 0 ? totalMs : null;
}

export const useRunTotalMs = (thread: Pick<TimedThread, "environmentId" | "id" | "latestRun">) =>
  useRunStartsStore((state) => resolveRunTotalMs(thread.latestRun, state.starts[keyOf(thread)]));

export const startRunTimeTracking = (registry: AtomRegistry.AtomRegistry) =>
  registry.subscribe(
    environmentThreadShells.threadShellsAtom,
    (threads) => {
      const { starts } = useRunStartsStore.getState();
      const next = withRunningStarts(starts, threads);
      if (next !== starts) useRunStartsStore.setState({ starts: next });
    },
    { immediate: true },
  );
