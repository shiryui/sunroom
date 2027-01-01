import { EnvironmentId, ProjectId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { parseRunStarts, resolveRunTotalMs, withRunningStarts } from "./runTime";

type Thread = Parameters<typeof withRunningStarts>[1][number];

const key = (id: string) => `machine:${id}`;
const run = (runId: string, startedAt: string, completedAt: string | null) =>
  ({
    runId: RunId.make(runId),
    status: completedAt === null ? "running" : "completed",
    requestedAt: startedAt,
    startedAt,
    completedAt,
    assistantMessageId: null,
  }) satisfies Thread["latestRun"];
const thread = (
  id: string,
  latestRun: NonNullable<Thread["latestRun"]>,
  activityStartedAt: string | null,
  activeRunId: RunId | null = latestRun.runId,
) =>
  ({
    environmentId: EnvironmentId.make("machine"),
    id: ThreadId.make(id),
    projectId: ProjectId.make("project"),
    latestRun,
    runtime: { activeRunId, activityStartedAt },
  }) as unknown as Thread;

it("counts a job that carried on after background work from its first start", () => {
  const starts = withRunningStarts({}, [
    thread("a", run("second", "2026-01-01T05:00:00.000Z", null), "2026-01-01T00:00:00.000Z"),
  ]);
  expect(
    resolveRunTotalMs(
      run("second", "2026-01-01T05:00:00.000Z", "2026-01-01T05:10:00.000Z"),
      starts[key("a")],
    ),
  ).toBe(310 * 60_000);
});

it("follows a start that moves from queued to running", () => {
  const queued = withRunningStarts({}, [
    thread("a", run("one", "2026-01-01T00:00:00.000Z", null), "2026-01-01T00:00:00.000Z"),
  ]);
  const running = withRunningStarts(queued, [
    thread("a", run("one", "2026-01-01T00:01:00.000Z", null), "2026-01-01T00:01:00.000Z"),
  ]);
  expect(running[key("a")]?.startedAt).toBe("2026-01-01T00:01:00.000Z");
});

it("gives no total for a job it never saw running", () => {
  const finished = run("new", "2026-01-01T00:00:00.000Z", "2026-01-01T00:10:00.000Z");
  const seen = { runId: "old", startedAt: "2025-12-31T00:00:00.000Z" };
  expect(resolveRunTotalMs(finished, undefined)).toBeNull();
  expect(resolveRunTotalMs(finished, seen)).toBeNull();
  expect(withRunningStarts({}, [thread("a", finished, null, null)])).toEqual({});
});

it("ignores a latest message that is not the one being worked on", () => {
  const queued = run("queued", "2026-01-01T00:00:00.000Z", null);
  expect(
    withRunningStarts({}, [thread("a", queued, "2026-01-01T00:00:00.000Z", RunId.make("earlier"))]),
  ).toEqual({});
});

it("keeps the same record when nothing changed, and forgets the oldest chats", () => {
  const threads = Array.from({ length: 201 }, (_, index) =>
    thread(
      `chat-${index}`,
      run(`run-${index}`, "2026-01-01T00:00:00.000Z", null),
      "2026-01-01T00:00:00.000Z",
    ),
  );
  const starts = withRunningStarts({}, threads);
  expect(Object.keys(starts)).toHaveLength(200);
  expect(starts[key("chat-0")]).toBeUndefined();
  expect(withRunningStarts(starts, threads.slice(1))).toBe(starts);
});

const good = { runId: "one", startedAt: "2026-01-01T00:00:00.000Z" };
it.each([
  { saved: { starts: { a: good } }, starts: { a: good } },
  { saved: { starts: { a: good, b: { runId: 5 }, c: null } }, starts: { a: good } },
  { saved: { starts: { a: { ...good, startedAt: "soon" } } }, starts: {} },
  { saved: { starts: "a" }, starts: {} },
  { saved: null, starts: {} },
  { saved: undefined, starts: {} },
])("reads saved starts from $saved", ({ saved, starts }) => {
  expect(parseRunStarts(saved)).toEqual({ starts });
});
