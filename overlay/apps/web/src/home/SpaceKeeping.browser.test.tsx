import { spaceAnchorId } from "@t3tools/client-runtime/state/space-anchor";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import {
  dispatchedCommands,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
  type FakeThread,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
import { act, fakeTimers } from "../../test/render";
import "../index.css";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const taxes = { id: "taxes", name: "Taxes" };
const openChat: FakeThread = {
  ...threadWithHistory("tax", 1),
  title: "File the tax form",
  shell: { group: taxes },
};
const settledChat: FakeThread = {
  ...openChat,
  shell: { settledOverride: "settled", group: taxes },
};
const anchor = (shell: FakeThread["shell"] = {}): FakeThread => ({
  id: spaceAnchorId(taxes.id),
  title: "Hidden taxes chat",
  runs: [],
  items: [],
  shell: { group: taxes, ...shell },
});
const options = {
  settings: { threadGroupsEnabled: true, defaultThreadEnvMode: "local" as const },
  acceptCommands: true,
};
const sidebarSpace = () =>
  page.getByRole("region", { name: "Spaces" }).getByRole("link", { name: "Taxes" });

const saveSpacesOn = (machine: string) => {
  vi.stubEnv("VITE_HOME_SPACES_ON", machine);
  return { [Symbol.dispose]: () => void vi.unstubAllEnvs() };
};
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1_000));

it("saves one hidden chat for a space that has none, after a wait", async () => {
  await page.viewport(1280, 900);
  using _machine = saveSpacesOn("");
  using _timers = fakeTimers({ shouldAdvanceTime: true });
  using _environment = installFakeEnvironment([openChat], options);
  await using _app = await openApp("/");

  await expect.element(sidebarSpace()).toBeVisible();
  await pass(15);
  expect(dispatchedCommands()).toEqual([]);
  await pass(20);
  await vi.waitFor(() => expect(dispatchedCommands()).toHaveLength(2));
  await pass(60);
  expect(dispatchedCommands()).toEqual([
    expect.objectContaining({
      type: "thread.create",
      threadId: spaceAnchorId(taxes.id),
      group: taxes,
    }),
    expect.objectContaining({ type: "thread.auto-settle.set", enabled: false }),
  ]);
});

it("saves nothing while the machine for spaces is missing", async () => {
  await page.viewport(1280, 900);
  using _machine = saveSpacesOn("another machine");
  using _timers = fakeTimers({ shouldAdvanceTime: true });
  using _environment = installFakeEnvironment([openChat], options);
  await using _app = await openApp("/");

  await expect.element(sidebarSpace()).toBeVisible();
  await pass(60);
  expect(dispatchedCommands()).toEqual([]);
});

it("still lists a space whose chats are all settled", async () => {
  await page.viewport(1280, 900);
  using _machine = saveSpacesOn("");
  using _timers = fakeTimers({ shouldAdvanceTime: true });
  using _environment = installFakeEnvironment([settledChat, anchor()], options);
  await using _app = await openApp("/");

  await expect.element(sidebarSpace()).toBeVisible();
  await pass(60);
  expect(dispatchedCommands()).toEqual([]);
});

it("reopens a hidden chat that was settled with its space", async () => {
  await page.viewport(1280, 900);
  using _timers = fakeTimers({ shouldAdvanceTime: true });
  using _environment = installFakeEnvironment(
    [settledChat, anchor({ settledOverride: "settled" })],
    options,
  );
  await using _app = await openApp("/");

  await expect.element(sidebarSpace()).toBeVisible();
  await pass(35);
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toEqual([
      expect.objectContaining({ type: "thread.unsettle", threadId: spaceAnchorId(taxes.id) }),
    ]),
  );
});
