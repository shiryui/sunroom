import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  NodeId,
  ProjectId,
  ProviderSessionId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { spaceAnchorId } from "@t3tools/client-runtime/state/space-anchor";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  answerRpc,
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  rejectPendingCommand,
  threadWithHistory,
  type FakeDriver,
  type FakeThread,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { getClientSettings } from "../hooks/useSettings";
import "../index.css";
import * as shelfHooks from "../state/olderSettledShelf";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useUiStateStore } from "../uiStateStore";
import { startRunTimeTracking, useRunStartsStore } from "./runTime";
import { NO_SPACE, useHiddenSpacesStore } from "./spaceFilter";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- wraps the real hook so one test can give the server older settled chats
vi.mock(import("../state/olderSettledShelf"), async (original) => {
  const actual = await original();
  return { ...actual, useOlderSettledShelf: vi.fn(actual.useOlderSettledShelf) };
});

type RequestKind = "command" | "user_input";

function waitingThread(input: {
  readonly name: string;
  readonly title: string;
  readonly kind: RequestKind;
  readonly askedAt: string;
  readonly request:
    | Pick<Extract<OrchestrationV2TurnItem, { type: "approval_request" }>, "type" | "prompt">
    | Pick<Extract<OrchestrationV2TurnItem, { type: "user_input_request" }>, "type" | "questions">;
  readonly delegatedBy?: ThreadId;
}): FakeThread {
  const thread = threadWithHistory(input.name, 1);
  const requestId = RuntimeRequestId.make(`${input.name}-request`);
  const createdAt = DateTime.makeUnsafe(input.askedAt);
  const base = {
    id: TurnItemId.make(`${input.name}-request-item`),
    threadId: thread.id,
    runId: thread.runs[0]!.id,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 10,
    title: null,
    startedAt: createdAt,
    updatedAt: createdAt,
    status: "waiting" as const,
    completedAt: null,
    requestId,
  };
  const item: OrchestrationV2TurnItem =
    input.request.type === "approval_request"
      ? { ...base, ...input.request, requestKind: "command" }
      : { ...base, ...input.request };
  return {
    ...thread,
    title: input.title,
    ...(input.delegatedBy ? { providerSubagentOf: input.delegatedBy } : {}),
    items: [...thread.items, item],
    runtimeRequests: [
      {
        id: requestId,
        nodeId: NodeId.make(`${input.name}-node`),
        providerTurnId: null,
        nativeRequestRef: null,
        kind: input.kind,
        status: "pending",
        responseCapability: {
          type: "live",
          providerSessionId: ProviderSessionId.make(`${input.name}-session`),
        },
        createdAt,
        resolvedAt: null,
      },
    ],
    shell: {
      status: "waiting",
      ...(input.delegatedBy ? { creationSource: "mcp" as const } : {}),
      pendingRuntimeRequest: { id: requestId, kind: input.kind, createdAt },
    },
  };
}

const questionThread = waitingThread({
  name: "question",
  title: "Pick a chart colour",
  kind: "user_input",
  askedAt: "2026-03-17T19:20:00.000Z",
  request: {
    type: "user_input_request",
    questions: [
      {
        id: "colour",
        header: "Colour",
        question: "Which colour should the `sales` chart use?",
        options: [
          { label: "Blue", description: "Matches the other charts" },
          { label: "Green", description: "Stands out more" },
        ],
      },
    ],
  },
});

const docs = ProjectId.make("project-docs");
const launch = { id: "launch", name: "Site launch", icon: { kind: "emoji" as const, emoji: "🚀" } };
const grouped = (
  thread: FakeThread,
  shell: FakeThread["shell"] = {},
  group: { id: string; name: string } = launch,
): FakeThread => ({ ...thread, shell: { ...thread.shell, ...shell, group } });
const spaceThreads = () => [
  grouped(questionThread),
  grouped(
    { ...threadWithHistory("running", 1), title: "Refactor the login page" },
    { status: "running" },
  ),
  grouped(
    { ...threadWithHistory("notes", 1), title: "Write the release notes" },
    { projectId: docs },
  ),
  grouped(
    { ...threadWithHistory("old", 1), title: "Buy the domain" },
    { settledOverride: "settled" },
  ),
  { ...threadWithHistory("loose", 1), title: "Unrelated chat" },
  grouped(
    { ...threadWithHistory("tax", 1), title: "File the tax form" },
    { settledOverride: "settled" },
    { id: "taxes", name: "Taxes" },
  ),
];
const options = {
  settings: { threadGroupsEnabled: true, defaultThreadEnvMode: "local" },
  extraProjects: [{ id: docs, title: "docs" }],
  acceptCommands: true,
};

function recordRpc(method: string) {
  const calls: unknown[] = [];
  const answer = answerRpc(method, (input) => {
    calls.push(input);
    return Effect.never;
  });
  return { calls, [Symbol.dispose]: () => answer[Symbol.dispose]() };
}

it("gathers a space's chats and answers one from there", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp("/spaces");

  const main = page.getByRole("main");
  await expect
    .element(main.getByRole("region", { name: "Current" }).getByText("4 chats"))
    .toBeVisible();
  await expect
    .element(main.getByRole("region", { name: "Finished" }).getByText("Taxes"))
    .toBeVisible();
  const sidebarSpaces = page.getByRole("region", { name: "Spaces" });
  await expect.element(sidebarSpaces.getByText("Taxes")).not.toBeInTheDocument();
  await userEvent.click(sidebarSpaces.getByRole("link", { name: /Site launch/ }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/spaces/launch"));

  const inSection = (section: string, title: string) =>
    main.getByRole("region", { name: section }).getByText(title);
  await expect.element(inSection("Running now", "Refactor the login page")).toBeVisible();
  await expect.element(inSection("Chats", "Write the release notes")).toBeVisible();
  await expect.element(inSection("Snoozed or settled", "Buy the domain")).toBeVisible();
  await expect.element(main.getByText("Unrelated chat")).not.toBeInTheDocument();

  const question = main.getByRole("article", { name: "Pick a chart colour" });
  await userEvent.click(question.getByRole("button", { name: /Green/ }));
  await userEvent.click(question.getByRole("button", { name: "Send answer" }));
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toContainEqual(
      expect.objectContaining({ type: "runtime-request.respond", threadId: "question" }),
    ),
  );
});

it("calls a space a space in its heading menu and edit window", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");

  await userEvent.click(
    page.getByRole("button", { name: "Space actions for Site launch" }).first(),
  );
  const menu = page.getByRole("menu");
  await expect.element(menu.getByRole("menuitem", { name: "Edit space" })).toBeVisible();
  await expect.element(menu.getByRole("menuitem", { name: "Delete space" })).toBeVisible();
  await expect.element(menu.getByText(/group/i)).not.toBeInTheDocument();

  await userEvent.click(menu.getByRole("menuitem", { name: "Edit space" }));
  const dialog = page.getByRole("dialog", { name: "Edit space" });
  await expect.element(dialog).toBeVisible();
  await expect.element(dialog.getByText(/group/i)).not.toBeInTheDocument();
  await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await expect.element(dialog).not.toBeInTheDocument();
});

it("counts what is in each sidebar section", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");

  for (const [section, count] of [
    ["Needs me", 1],
    ["Projects", 2],
  ] as const) {
    const heading = page
      .getByRole("region", { name: section })
      .getByRole("button", { name: `${section} ${count}`, exact: true });
    await expect.element(heading).toBeVisible();
    await userEvent.click(heading);
    await expect.element(heading).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(heading);
  }
});

it.each([
  { spaces: "spaces", chats: spaceThreads, count: 1, listed: "Site launch" },
  { spaces: "no spaces", chats: () => [questionThread], count: 0, listed: "No current spaces" },
])(
  "folds the list from the heading and opens the page from its first row, with $spaces",
  async (scenario) => {
    await page.viewport(1280, 900);
    using _drawers = closedDrawers();
    using _environment = installFakeEnvironment(scenario.chats(), options);
    await using app = await openApp("/");
    const section = page.getByRole("region", { name: "Spaces" });
    const heading = section.getByRole("button", { name: `Spaces ${scenario.count}`, exact: true });
    const allSpaces = section.getByRole("link", { name: "All spaces", exact: true });
    expect(section.getByRole("link").elements()[0]).toBe(allSpaces.element());
    await expect.element(allSpaces).not.toHaveAttribute("aria-current");

    await userEvent.click(heading);
    await expect.element(section.getByText(scenario.listed)).not.toBeInTheDocument();
    await expect.element(allSpaces).not.toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe("/");
    await userEvent.click(heading);
    await expect.element(section.getByText(scenario.listed)).toBeVisible();

    await userEvent.click(allSpaces);
    await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/spaces"));
    await expect.element(allSpaces).toHaveAttribute("aria-current", "page");
    await expect.element(section.getByText(scenario.listed)).toBeVisible();
  },
);

it("starts a chat that joins the space when sent", async () => {
  await page.viewport(1280, 900);
  using launch = recordRpc(ORCHESTRATION_V2_WS_METHODS.launchThread);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp("/spaces/launch");

  await userEvent.click(page.getByRole("main").getByRole("combobox", { name: "Project" }));
  await userEvent.click(page.getByRole("option", { name: "docs" }));
  await userEvent.type(
    page.getByRole("textbox", { name: "Message for a new chat" }),
    "Check the links",
  );
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Check the links");
  expect(app.router.state.location.pathname).toMatch(/^\/draft\//);
  expect(launch.calls).toEqual([]);

  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(launch.calls).toContainEqual(
      expect.objectContaining({
        projectId: docs,
        group: expect.objectContaining({ id: "launch", name: "Site launch" }),
      }),
    ),
  );
});

const choosesSpace = async (current: string, next: string) => {
  await userEvent.click(page.getByRole("button", { name: current, exact: true }));
  await userEvent.click(page.getByRole("menuitemradio", { name: next, exact: true }));
};

it("moves a typed new chat between spaces and joins the one shown when sent", async () => {
  await page.viewport(1280, 900);
  using sent = recordRpc(ORCHESTRATION_V2_WS_METHODS.launchThread);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  using _draft = saveDraft("moving", "Check the links");
  using _other = saveDraft("already-there", "Another launch draft", launch);
  await using app = await openApp("/draft/moving");
  const space = () =>
    useComposerDraftStore.getState().getDraftSession(DraftId.make("moving"))?.group?.id;

  await choosesSpace("Choose a space", "Site launch");
  await expect.element(page.getByRole("button", { name: "Space: Site launch" })).toBeVisible();
  expect(space()).toBe("launch");
  await choosesSpace("Space: Site launch", "No space");
  await expect.element(page.getByRole("button", { name: "Choose a space" })).toBeVisible();
  expect(space()).toBeUndefined();
  await choosesSpace("Choose a space", "Site launch");
  expect(app.router.state.location.pathname).toBe("/draft/moving");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Check the links");
  expect(
    useComposerDraftStore.getState().getComposerDraft(DraftId.make("already-there"))?.prompt,
  ).toBe("Another launch draft");

  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(sent.calls).toContainEqual(
      expect.objectContaining({
        projectId: docs,
        group: expect.objectContaining({ id: "launch", name: "Site launch" }),
      }),
    ),
  );
});

it("names a new space from the new chat screen", async () => {
  await page.viewport(1280, 900);
  using launch = recordRpc(ORCHESTRATION_V2_WS_METHODS.launchThread);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  using _draft = saveDraft("naming", "Plan the beds");
  await using _app = await openApp("/draft/naming");

  await userEvent.click(page.getByRole("button", { name: "Choose a space" }));
  await userEvent.click(page.getByRole("menuitem", { name: "New space…" }));
  const name = page.getByRole("textbox", { name: "Name of the new space" });
  await expect.element(name).toHaveFocus();
  await userEvent.fill(name, "site LAUNCH");
  await expect.element(page.getByRole("button", { name: "Use this space" })).toBeVisible();
  await userEvent.fill(name, "Garden");
  await userEvent.click(page.getByRole("button", { name: "Create space" }));
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Space: Garden" }));
  await expect
    .element(page.getByRole("menuitemradio", { name: "Garden" }))
    .toHaveAttribute("aria-checked", "true");
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(launch.calls).toContainEqual(
      expect.objectContaining({ group: expect.objectContaining({ name: "Garden" }) }),
    ),
  );
});

it("offers no space on a machine with spaces off", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), { ...options, settings: {} });
  using _draft = saveDraft("spaces-off", "Check the links");
  await using _app = await openApp("/draft/spaces-off");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Check the links");
  await expect.element(page.getByRole("combobox", { name: "docs" })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Choose a space" }))
    .not.toBeInTheDocument();
});

it("carries a picked file into the space's new chat", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp("/spaces/launch");
  const open = page.getByRole("button", { name: "Open as a new chat" });
  await expect.element(open).toBeDisabled();
  await userEvent.upload(
    document.querySelector<HTMLInputElement>('form input[type="file"]')!,
    new File(["remember the milk"], "notes.txt", { type: "text/plain" }),
  );
  await userEvent.click(open);

  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/draft\//));
  const draftId = DraftId.make(app.router.state.location.pathname.split("/").at(-1)!);
  await vi.waitFor(() => {
    const { getComposerDraft, getDraftSession } = useComposerDraftStore.getState();
    expect(getComposerDraft(draftId)?.files.map(({ name }) => name)).toEqual(["notes.txt"]);
    expect(getDraftSession(draftId)?.group?.id).toBe("launch");
  });
});

it.each(["/", "/spaces/launch"])("keeps the last chat above attached files on %s", async (path) => {
  await page.viewport(390, 560);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp(path);
  const main = page.getByRole("main");
  const lastChat = main.getByRole("listitem").getByRole("link").last();
  await expect.element(lastChat).toBeInTheDocument();
  await userEvent.upload(
    document.querySelector<HTMLInputElement>('form input[type="file"]')!,
    ["one.txt", "two.txt", "three.txt", "four.txt"].map((name) => new File([name], name)),
  );
  await expect.element(page.getByText("four.txt")).toBeVisible();
  main
    .element()
    .querySelector(".overflow-y-auto")!
    .scrollTo({ top: Number.MAX_SAFE_INTEGER, behavior: "instant" });
  expect(lastChat.element().getBoundingClientRect().bottom).toBeLessThan(
    page.getByRole("form", { name: "Start a new chat" }).element().getBoundingClientRect().top,
  );
});

it("saves an empty space without starting an agent", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp("/spaces");

  const name = page.getByRole("textbox", { name: "Name of the new space" });
  await userEvent.type(name, "site LAUNCH");
  await expect.element(page.getByRole("button", { name: "Open space" })).toBeVisible();
  await userEvent.fill(name, "Garden");
  await userEvent.click(page.getByRole("button", { name: "Choose an emoji" }));
  await userEvent.fill(page.getByRole("textbox", { name: "Search emojis" }), "🪴");
  await expect
    .element(page.getByRole("textbox", { name: "Search emojis" }))
    .not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Create space" }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/spaces\/.+/));

  const spaceId = app.router.state.location.pathname.split("/").at(-1)!;
  const threadId = spaceAnchorId(spaceId);
  expect(dispatchedCommands()).toEqual([
    expect.objectContaining({
      type: "thread.create",
      threadId,
      title: "Garden",
      group: { id: spaceId, name: "Garden", icon: { kind: "emoji", emoji: "🪴" } },
    }),
    expect.objectContaining({ type: "thread.auto-settle.set", threadId, enabled: false }),
  ]);
  expect(dispatchedCommands()[0]).not.toHaveProperty("initialMessage");
});

it("stays on the form when the machine refuses the space", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), {
    ...options,
    holdCommand: (command) => command.type === "thread.create",
  });
  await using app = await openApp("/spaces");

  await userEvent.fill(page.getByRole("textbox", { name: "Name of the new space" }), "Garden");
  await userEvent.click(page.getByRole("button", { name: "Create space" }));
  await vi.waitFor(() => expect(dispatchedCommands()).toHaveLength(1));
  await rejectPendingCommand("No room");
  await expect.element(page.getByText("Couldn’t save the space")).toBeVisible();
  expect(app.router.state.location.pathname).toBe("/spaces");
});

const garden = { id: "garden", name: "Garden" };
const gardenAnchor: FakeThread = {
  id: spaceAnchorId(garden.id),
  title: "Hidden garden chat",
  runs: [],
  items: [],
  shell: { group: garden },
};

it("lists an empty space but never its hidden chat", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([gardenAnchor, ...spaceThreads()], options);
  await using app = await openApp("/");

  const link = page.getByRole("region", { name: "Spaces" }).getByRole("link", { name: "Garden" });
  await expect.element(link).toBeVisible();
  await expect.element(page.getByText("Unrelated chat").first()).toBeVisible();
  expect(page.getByText("Hidden garden chat").elements()).toHaveLength(0);
  await userEvent.click(link);
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/spaces/garden"));
  await expect.element(page.getByText(/No chats yet/)).toBeVisible();
  await expect.element(page.getByRole("combobox", { name: "Project" })).toBeVisible();
  expect(page.getByText("Hidden garden chat").elements()).toHaveLength(0);
});

it("deletes an empty space with its hidden chat", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([gardenAnchor, ...spaceThreads()], options);
  await using app = await openApp("/spaces/garden");

  await userEvent.click(page.getByRole("button", { name: "Delete space" }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/spaces"));
  expect(dispatchedCommands()).toEqual([
    expect.objectContaining({
      type: "thread.delete",
      threadId: gardenAnchor.id,
      onlyIfUnused: true,
    }),
  ]);
});

it("keeps the chats when a space that has some is deleted", async () => {
  await page.viewport(1280, 900);
  const chat = grouped({ ...threadWithHistory("beds", 1), title: "Plan the beds" }, {}, garden);
  using _environment = installFakeEnvironment([gardenAnchor, chat], options);
  await using _app = await openApp("/spaces/garden");

  await userEvent.click(page.getByRole("button", { name: "Delete space" }));
  await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Delete space" }));
  await vi.waitFor(() =>
    expect(dispatchedCommands().filter(({ type }) => type !== "thread.visit")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "thread.delete", threadId: gardenAnchor.id }),
        expect.objectContaining({ type: "thread.group.set", threadId: chat.id, group: null }),
      ]),
    ),
  );
  expect(dispatchedCommands().filter(({ type }) => type === "thread.delete")).toHaveLength(1);
});

it("offers to turn spaces on when the machine has them off", async () => {
  await page.viewport(1280, 900);
  using update = recordRpc(WS_METHODS.serverUpdateSettings);
  using _environment = installFakeEnvironment(spaceThreads(), { ...options, settings: {} });
  await using _app = await openApp("/spaces");

  await expect.element(page.getByRole("button", { name: "Turn on spaces" })).toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Name of the new space" }))
    .not.toBeInTheDocument();
  await expect.element(page.getByRole("main").getByText("Site launch")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Turn on spaces" }));
  await vi.waitFor(() =>
    expect(update.calls).toEqual([
      expect.objectContaining({ patch: { threadGroupsEnabled: true } }),
    ]),
  );
});

it("says when a space no longer exists", async () => {
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/spaces/gone");

  await expect.element(page.getByText(/This space has no chats here/)).toBeVisible();
  await expect
    .element(page.getByRole("main").getByRole("link", { name: "All spaces" }))
    .toBeVisible();
});

it("changes the emoji on every chat of a space", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/spaces/launch");

  await userEvent.click(page.getByRole("button", { name: "Choose an emoji" }));
  await userEvent.fill(page.getByRole("textbox", { name: "Search emojis" }), "potted");
  await userEvent.click(page.getByRole("button", { name: "potted plant" }));
  const icon = { kind: "emoji", emoji: "🪴" };
  await vi.waitFor(() => {
    const changes = dispatchedCommands().map((command) => ({ ...command }));
    expect(changes).toHaveLength(4);
    for (const change of changes) {
      expect(change).toMatchObject({ group: { id: "launch", name: "Site launch", icon } });
    }
  });
});

const pointerAt = (type: string, { x, y }: { x: number; y: number }, buttons: number) =>
  new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 1,
    button: 0,
    buttons,
    clientX: x,
    clientY: y,
  });
const centerOf = (element: Element) => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2 };
};

async function liftChat(title: string) {
  const row = page.getByRole("button", { name: new RegExp(`^${title}\\b`) });
  await expect.element(row).toBeVisible();
  const start = centerOf(row.element());
  row.element().dispatchEvent(pointerAt("pointerdown", start, 1));
  document.dispatchEvent(pointerAt("pointermove", { x: start.x, y: start.y - 12 }, 1));
}
const dragTo = (element: Element) =>
  document.dispatchEvent(pointerAt("pointermove", centerOf(element), 1));
const dropOn = (element: Element) =>
  document.dispatchEvent(pointerAt("pointerup", centerOf(element), 0));
const highlighted = () => document.querySelector("[data-thread-move-over]");
const openSpacePage = () => document.querySelector('main [data-space-drop="launch"]')!;

it.each([
  {
    place: "its sidebar row",
    path: "/",
    target: () =>
      page
        .getByRole("region", { name: "Spaces" })
        .getByRole("link", { name: /Site launch/ })
        .element(),
  },
  {
    place: "its card",
    path: "/spaces",
    target: () =>
      page
        .getByRole("main")
        .getByRole("link", { name: /Site launch/ })
        .element(),
  },
  { place: "its open page", path: "/spaces/launch", target: openSpacePage },
])("adds a chat dropped on $place to the space", async ({ path, target }) => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp(path);

  await liftChat("Unrelated chat");
  await vi.waitFor(() => {
    dragTo(target());
    expect(highlighted()).toBe(target());
  });
  dropOn(target());

  await vi.waitFor(() =>
    expect(dispatchedCommands()).toEqual([
      expect.objectContaining({
        threadId: "loose",
        group: expect.objectContaining({ id: "launch" }),
      }),
    ]),
  );
  expect(highlighted()).toBeNull();
  expect(app.router.state.location.pathname).toBe(path);
});

it("leaves a chat alone when it is dropped on the space it is in", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/spaces/launch");

  await liftChat("Write the release notes");
  const mentions = page.getByText("Write the release notes");
  const mentionsBeforeLeavingTheList = mentions.elements().length;
  dragTo(openSpacePage());
  await vi.waitFor(() =>
    expect(mentions.elements().length).toBeGreaterThan(mentionsBeforeLeavingTheList),
  );
  expect(highlighted()).toBeNull();
  dropOn(openSpacePage());
  await vi.waitFor(() => expect(mentions.elements()).toHaveLength(mentionsBeforeLeavingTheList));
  expect(dispatchedCommands()).toEqual([]);
});

const orderedAt = DateTime.makeUnsafe("2026-03-18T00:00:00.000Z");
const manyChats = () => [
  ...spaceThreads(),
  ...Array.from({ length: 24 }, (_, index) => ({
    ...threadWithHistory(`filler-${index}`, 1),
    title: `Filler ${index}`,
    shell: { activeOrderKey: `n${String.fromCharCode(98 + index)}`, activeOrderAt: orderedAt },
  })),
];
const bar = (shelf: "snoozed" | "settled") => page.getByTestId(`sidebar-${shelf}-bar`);
const closedDrawers = () => {
  localStorage.clear();
  return { [Symbol.dispose]: () => localStorage.clear() };
};
const shelf = (name: "snoozed" | "settled") => page.getByTestId(`sidebar-${name}-shelf`);
const sidebarViewport = () =>
  document
    .querySelector('[data-testid="sidebar-settled-start"]')!
    .closest<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
const snoozedChats = () =>
  ["Renew the passport", "Book the dentist", "Order the cake"].map((title, index) => ({
    ...threadWithHistory(`snoozed-${index}`, 1),
    title,
    shell: {
      snoozedAt: DateTime.makeUnsafe("2026-03-17T19:00:00.000Z"),
      snoozedUntil: DateTime.makeUnsafe("2099-01-01T09:00:00.000Z"),
    },
  }));

it.each([
  { length: "short", chats: spaceThreads },
  { length: "long", chats: manyChats },
])("keeps Snoozed and Settled fixed below a $length chat list", async ({ chats }) => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([...chats(), ...snoozedChats()], options);
  await using _app = await openApp("/");
  await expect.element(bar("snoozed")).toHaveTextContent("Snoozed3");
  await expect.element(bar("settled")).toHaveTextContent("Settled2");

  const viewport = sidebarViewport();
  const topOf = (name: "snoozed" | "settled") => bar(name).element().getBoundingClientRect().top;
  const placesAtTheTop = [topOf("snoozed"), topOf("settled")];
  expect(viewport.getBoundingClientRect().bottom).toBeLessThanOrEqual(placesAtTheTop[0]!);
  viewport.scrollTop = viewport.scrollHeight;
  expect([topOf("snoozed"), topOf("settled")]).toEqual(placesAtTheTop);
  expect(viewport.textContent).not.toMatch(/Snoozed|Settled/);
});

const manySettled = () =>
  Array.from({ length: 30 }, (_, index) => ({
    ...threadWithHistory(`done-${index}`, 1),
    title: `Done ${index}`,
    shell: {
      settledOverride: "settled" as const,
      settledAt: DateTime.makeUnsafe(Date.UTC(2026, 1, 28 - index)),
    },
  }));
const chatRow = (title: string) => page.getByRole("button", { name: new RegExp(`^${title}\\b`) });
const boxOf = (element: Element) => element.getBoundingClientRect();

it.each([
  { screen: "a computer", width: 1280, height: 900 },
  { screen: "a phone", width: 390, height: 800 },
])("opens Snoozed or Settled below its heading, one at a time, on $screen", async (size) => {
  await page.viewport(size.width, size.height);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment(
    [...manyChats(), ...snoozedChats(), ...manySettled()],
    options,
  );
  await using _app = await openApp("/");
  if (size.width < 768)
    await userEvent.click(page.getByRole("button", { name: /sidebar/i }).first());
  await expect.element(bar("settled")).toBeInViewport({ ratio: 1 });
  const top = (name: "snoozed" | "settled") => boxOf(bar(name).element()).top;
  const closed = { snoozed: top("snoozed"), settled: top("settled") };

  await userEvent.click(bar("snoozed").getByRole("button"));
  await expect.element(chatRow("Renew the passport")).toBeInViewport({ ratio: 1 });
  expect(top("snoozed")).toBeLessThan(closed.snoozed);
  expect(top("settled")).toBe(closed.settled);
  expect(boxOf(chatRow("Renew the passport").element()).top).toBeGreaterThanOrEqual(
    boxOf(bar("snoozed").element()).bottom,
  );
  expect(sidebarViewport().contains(chatRow("Renew the passport").element())).toBe(false);

  await userEvent.click(bar("settled").getByRole("button"));
  await expect.element(chatRow("Done 0")).toBeInViewport({ ratio: 1 });
  await expect.element(chatRow("Renew the passport")).not.toBeInTheDocument();
  expect(top("snoozed")).toBeLessThan(closed.snoozed);
  expect(boxOf(chatRow("Done 0").element()).top).toBeGreaterThanOrEqual(
    boxOf(bar("settled").element()).bottom,
  );
  const dock = shelf("settled").element().parentElement!;
  expect(boxOf(dock).height).toBeLessThanOrEqual(boxOf(dock.parentElement!).height / 2 + 1);

  const showMore = shelf("settled").getByRole("button", { name: /^Show \d+ more$/ });
  const listScroll = sidebarViewport().scrollTop;
  await userEvent.click(showMore);
  await expect.element(chatRow("Done 25")).toBeInTheDocument();
  const drawer = shelf("settled")
    .element()
    .querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!;
  drawer.scrollTop = drawer.scrollHeight;
  expect(drawer.scrollTop).toBeGreaterThan(0);
  expect(sidebarViewport().scrollTop).toBe(listScroll);

  await userEvent.click(bar("settled").getByRole("button"));
  await expect.element(chatRow("Done 0")).not.toBeInTheDocument();
  expect({ snoozed: top("snoozed"), settled: top("settled") }).toEqual(closed);
});

it("shows one drawer when both were left open", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  localStorage.setItem("t3code:sidebar:snoozed-expanded", "true");
  localStorage.setItem("t3code:sidebar:settled-expanded", "true");
  using _environment = installFakeEnvironment([...manySettled(), ...snoozedChats()], options);
  await using _app = await openApp("/");

  await expect.element(chatRow("Done 0")).toBeVisible();
  await expect.element(chatRow("Renew the passport")).not.toBeInTheDocument();
  await userEvent.click(bar("snoozed").getByRole("button"));
  await expect.element(chatRow("Renew the passport")).toBeVisible();
  await expect.element(chatRow("Done 0")).not.toBeInTheDocument();
});

it("keeps the open chat out of the sidebar while its drawer is closed", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment([...manyChats(), ...manySettled()], options);
  await using _app = await openApp(`/${ENVIRONMENT_ID}/done-3`);

  await expect.element(bar("settled")).toHaveTextContent("Settled32");
  await expect.element(chatRow("Done 3")).not.toBeInTheDocument();
  await userEvent.click(bar("settled").getByRole("button"));
  await expect.element(chatRow("Done 3")).toBeInViewport({ ratio: 1 });
});

const listedChats = () => [
  ...sidebarViewport().querySelectorAll<HTMLElement>("li[data-thread-item]"),
];
const slotBelow = (row: HTMLElement) => ({ x: centerOf(row).x, y: boxOf(row).bottom - 4 });
const commandTypes = () => dispatchedCommands().map((command) => command.type);

it.each([
  { from: "settled", chat: "Done 2", wakes: "thread.unsettle" },
  { from: "snoozed", chat: "Book the dentist", wakes: "thread.unsnooze" },
] as const)("brings a chat back when dragged out of $from", async ({ from, chat, wakes }) => {
  await page.viewport(1280, 1200);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment(
    [...manyChats(), ...snoozedChats(), ...manySettled()],
    options,
  );
  await using _app = await openApp("/");
  await userEvent.click(bar(from).getByRole("button"));
  const target = listedChats().filter((row) => row.textContent?.includes("Filler"))[5]!;
  target.scrollIntoView({ block: "center" });
  await liftChat(chat);
  await vi.waitFor(() => {
    document.dispatchEvent(pointerAt("pointermove", slotBelow(target), 1));
    expect(
      page.getByTestId("sidebar-pinned-divider").element().querySelector(".text-primary"),
    ).not.toBeNull();
  });
  document.dispatchEvent(pointerAt("pointerup", slotBelow(target), 0));

  await vi.waitFor(() => expect(commandTypes()).toContain(wakes));
  await expect.poll(() => sidebarViewport().contains(chatRow(chat).element())).toBe(true);
  const rows = listedChats();
  const landed = rows.findIndex((row) => row.textContent?.includes(chat));
  expect(Math.abs(landed - rows.indexOf(target))).toBe(1);
});

it.each([
  { from: "settled", chat: "Done 4", wakes: "thread.unsettle" },
  { from: "snoozed", chat: "Renew the passport", wakes: "thread.unsnooze" },
] as const)(
  "brings a chat back without pinning it when dragged from $from to above the list",
  async ({ from, chat, wakes }) => {
    await page.viewport(1280, 900);
    using _drawers = closedDrawers();
    using _environment = installFakeEnvironment(
      [...manyChats(), ...snoozedChats(), ...manySettled()],
      options,
    );
    await using _app = await openApp("/");
    await userEvent.click(bar(from).getByRole("button"));
    await liftChat(chat);
    const aboveTheList = centerOf(
      page.getByRole("region", { name: "Needs me" }).getByRole("button").first().element(),
    );
    await vi.waitFor(() => {
      document.dispatchEvent(pointerAt("pointermove", aboveTheList, 1));
      expect(
        page.getByTestId("sidebar-pinned-divider").element().querySelector(".text-primary"),
      ).not.toBeNull();
    });
    document.dispatchEvent(pointerAt("pointerup", aboveTheList, 0));
    await vi.waitFor(() => expect(commandTypes()).toContain(wakes));
    expect(commandTypes()).not.toContain("thread.pin");
  },
);

it("pins a settled chat dragged to the top of the list", async () => {
  await page.viewport(1280, 1200);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment([...manyChats(), ...manySettled()], options);
  await using _app = await openApp("/");
  await userEvent.click(bar("settled").getByRole("button"));
  await liftChat("Done 2");
  const pinned = page.getByTestId("sidebar-pinned-header");
  const above = () => ({ x: centerOf(pinned.element()).x, y: boxOf(pinned.element()).top + 4 });
  await vi.waitFor(() => {
    document.dispatchEvent(pointerAt("pointermove", above(), 1));
    expect(pinned.element().querySelector(".text-primary")).not.toBeNull();
  });
  document.dispatchEvent(pointerAt("pointerup", above(), 0));
  await vi.waitFor(() => expect(commandTypes()).toContain("thread.pin"));
});

it("never settles a snoozed chat flicked onto the list", async () => {
  await page.viewport(1280, 1200);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment([...manyChats(), ...snoozedChats()], options);
  await using _app = await openApp("/");
  await userEvent.click(bar("snoozed").getByRole("button"));
  const target = listedChats().find((row) => row.textContent?.includes("Filler"))!;
  target.scrollIntoView({ block: "center" });
  const point = slotBelow(target);
  await liftChat("Order the cake");
  document.dispatchEvent(pointerAt("pointermove", point, 1));
  document.dispatchEvent(pointerAt("pointerup", point, 0));
  await expect.element(page.getByTestId("sidebar-pinned-divider")).toHaveTextContent("");
  expect(commandTypes()).not.toContain("thread.settle");
});

it("keeps an open drawer still while the list is reordered", async () => {
  await page.viewport(1280, 1200);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment([...manyChats(), ...manySettled()], options);
  await using _app = await openApp("/");
  await userEvent.click(bar("settled").getByRole("button"));
  const fillers = listedChats().filter((row) => row.textContent?.includes("Filler"));
  fillers[4]!.scrollIntoView({ block: "center" });
  const settledTops = () =>
    [...shelf("settled").element().querySelectorAll("li")].map((row) => boxOf(row).top);
  const before = settledTops();
  await liftChat("Filler 2");
  await vi.waitFor(() => {
    document.dispatchEvent(pointerAt("pointermove", slotBelow(fillers[5]!), 1));
    expect(fillers[4]!.style.transform).not.toBe("");
  });
  expect(settledTops()).toEqual(before);
  document.dispatchEvent(pointerAt("pointerup", slotBelow(fillers[5]!), 0));
  await vi.waitFor(() => expect(commandTypes()).toEqual(["thread.active.reorder"]));
  expect(settledTops()).toEqual(before);
});

it.each(["settled", "snoozed"] as const)(
  "changes nothing when a chat is dropped back in its own %s drawer",
  async (from) => {
    await page.viewport(1280, 900);
    using _drawers = closedDrawers();
    using _environment = installFakeEnvironment(
      [...manyChats(), ...snoozedChats(), ...manySettled()],
      options,
    );
    await using _app = await openApp("/");
    sidebarViewport().scrollTop = 120;
    await userEvent.click(bar(from).getByRole("button"));
    const [lifted, neighbour] =
      from === "settled" ? ["Done 2", "Done 1"] : ["Book the dentist", "Renew the passport"];
    await liftChat(lifted!);
    document.dispatchEvent(pointerAt("pointermove", centerOf(chatRow("Filler 10").element()), 1));
    dragTo(chatRow(neighbour!).element());
    expect(highlighted()).toBeNull();
    dropOn(chatRow(neighbour!).element());
    await expect.element(chatRow(lifted!)).toBeVisible();
    expect(shelf(from).element().contains(chatRow(lifted!).element())).toBe(true);
    expect(dispatchedCommands()).toEqual([]);
  },
);

it("settles a chat dropped on an open drawer's chats", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment([...manyChats(), ...manySettled()], options);
  await using _app = await openApp("/");
  await userEvent.click(bar("settled").getByRole("button"));
  await liftChat("Filler 23");
  await vi.waitFor(() => {
    dragTo(chatRow("Done 1").element());
    expect(highlighted()).toBe(shelf("settled").element());
  });
  dropOn(chatRow("Done 1").element());
  await vi.waitFor(() => expect(commandTypes()).toEqual(["thread.settle"]));
});

async function dropOnBar(chat: string, name: "snoozed" | "settled") {
  await expect.element(bar(name)).toBeVisible();
  await liftChat(chat);
  await vi.waitFor(() => {
    dragTo(bar(name).element());
    expect(highlighted()).toBe(shelf(name).element());
  });
  dropOn(bar(name).element());
}

it("settles a chat dropped on Settled", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment(manyChats(), options);
  await using _app = await openApp("/");

  await dropOnBar("Filler 23", "settled");
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toEqual([
      expect.objectContaining({ type: "thread.settle", threadId: "filler-23" }),
    ]),
  );
});

it("asks until when a chat dropped on Snoozed should sleep, even when nothing is snoozed", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment(manyChats(), options);
  await using _app = await openApp("/");

  await dropOnBar("Filler 23", "snoozed");
  await expect.element(page.getByRole("menuitem", { name: /Custom/ })).toBeVisible();
  expect(dispatchedCommands()).toEqual([]);
  await userEvent.click(page.getByRole("menuitem", { name: /Tomorrow/ }));
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toEqual([
      expect.objectContaining({ type: "thread.snooze", threadId: "filler-23" }),
    ]),
  );
});

const projectNames = () =>
  page
    .getByRole("region", { name: "Projects" })
    .getByRole("button", { name: /^Show only/ })
    .elements()
    .map((row) => row.getAttribute("aria-label")!.replace("Show only ", ""));
const projectRow = (name: string) =>
  page.getByRole("button", { name: `Show only ${name}`, exact: true });
const threeProjects = {
  ...options,
  extraProjects: [
    { id: docs, title: "docs" },
    { id: ProjectId.make("project-garden"), title: "garden" },
    { id: ProjectId.make("project-music"), title: "music" },
  ],
};
const mouseAt = (type: string, { x, y }: { x: number; y: number }) =>
  new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: type === "mouseup" ? 0 : 1,
    clientX: x,
    clientY: y,
  });

async function dragProject(name: string, onto: string) {
  const start = centerOf(projectRow(name).element());
  const end = centerOf(projectRow(onto).element());
  const step = Math.sign(end.y - start.y);
  projectRow(name).element().dispatchEvent(mouseAt("mousedown", start));
  document.dispatchEvent(mouseAt("mousemove", { x: start.x, y: start.y + step * 10 }));
  await vi.waitFor(() => {
    document.dispatchEvent(mouseAt("mousemove", { x: end.x, y: end.y + step * 4 }));
    expect(projectRow(onto).element().closest("li")!.style.transform).not.toBe("");
  });
  document.dispatchEvent(mouseAt("mouseup", { x: end.x, y: end.y + step * 4 }));
  projectRow(name).element().dispatchEvent(mouseAt("click", end));
}

const savedProjectOrder = () => {
  const previous = useUiStateStore.getState().projectOrder;
  return { [Symbol.dispose]: () => useUiStateStore.setState({ projectOrder: previous }) };
};

it("reorders projects by dragging and saves that order", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _order = savedProjectOrder();
  using _environment = installFakeEnvironment(spaceThreads(), threeProjects);
  await using _app = await openApp("/");
  await expect.element(projectRow("music")).toBeVisible();
  const [first, second, third, last] = projectNames();

  await dragProject(last!, first!);
  await expect.poll(projectNames).toEqual([last, first, second, third]);
  expect(getClientSettings().sidebarProjectSortOrder).toBe("manual");
  await expect.element(projectRow(last!)).toHaveAttribute("aria-pressed", "false");

  await dragProject(last!, second!);
  await expect.poll(projectNames).toEqual([first, second, last, third]);
  await expect
    .poll(() => Object.values(localStorage).some((saved) => saved.includes("projectOrder")))
    .toBe(true);
});

it("still filters by a project on a plain click", async () => {
  await page.viewport(1280, 900);
  using _drawers = closedDrawers();
  using _environment = installFakeEnvironment(spaceThreads(), threeProjects);
  await using _app = await openApp("/");
  await userEvent.click(projectRow("docs"));
  await expect.element(projectRow("docs")).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(projectRow("docs"));
});

const twoSpaces = () => [
  ...spaceThreads(),
  grouped({ ...threadWithHistory("beds", 1), title: "Plan the beds" }, {}, garden),
];

const unfiltered = () => {
  localStorage.clear();
  const reset = () => {
    useHiddenSpacesStore.setState({ hiddenKeys: [] });
    useUiStateStore.setState({
      sidebarExcludedProjectKeys: [],
      sidebarExcludedEnvironmentIds: [],
    });
    localStorage.clear();
  };
  reset();
  return { [Symbol.dispose]: reset };
};
const filterButton = (name: string) => page.getByRole("combobox", { name, exact: true });
const projectBox = (name: string) => page.getByRole("option", { name: new RegExp(`^${name}`) });
async function openProjectBoxes(current: string) {
  await userEvent.click(filterButton(current));
  if (!current.includes("Projects:")) {
    await userEvent.click(page.getByRole("button", { name: "All projects", exact: true }));
  }
  await expect.element(projectBox("All projects")).toBeVisible();
}
async function clickProjectBox(current: string, name: string) {
  await openProjectBoxes(current);
  await userEvent.click(projectBox(name));
  await userEvent.keyboard("{Escape}");
  await expect.element(projectBox("All projects")).not.toBeInTheDocument();
}
const spaceBox = (name: string) => page.getByRole("checkbox", { name, exact: true });
async function openSpaceBoxes(current: string) {
  await userEvent.click(filterButton(current));
  const fold = page.getByRole("button", { name: "All spaces", exact: true });
  if (!current.includes("·")) await userEvent.click(fold);
  await expect.element(spaceBox("All spaces")).toBeVisible();
}
async function closeFilter() {
  await userEvent.keyboard("{Escape}");
  await expect.element(spaceBox("All spaces")).not.toBeInTheDocument();
}
async function showOnly(current: string, ...spaces: ReadonlyArray<string>) {
  await openSpaceBoxes(current);
  await userEvent.click(spaceBox("All spaces"));
  for (const space of spaces) await userEvent.click(spaceBox(space));
  await closeFilter();
}
async function showEverySpace(current: string) {
  await openSpaceBoxes(current);
  await userEvent.click(spaceBox("All spaces"));
  await closeFilter();
}
const saveDraft = (id: string, prompt: string, group?: typeof launch) => {
  const before = useComposerDraftStore.getState();
  before.setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, docs), DraftId.make(id), {
    threadId: ThreadId.make(`${id}-thread`),
    createdAt: "2026-03-17T19:00:00.000Z",
    ...(group ? { group } : {}),
  });
  before.setPrompt(DraftId.make(id), prompt);
  return { [Symbol.dispose]: () => useComposerDraftStore.setState(before, true) };
};

it("shows only one space's chats and drafts, remembers it, and clears it", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  using _loose = saveDraft("loose-draft", "A loose draft");
  using _joined = saveDraft("space-draft", "A launch draft", launch);
  {
    await using _app = await openApp("/");
    await expect.element(chatRow("Unrelated chat")).toBeVisible();
    await expect.element(page.getByText("A loose draft")).toBeVisible();
    await showOnly("Projects", "Site launch");
    await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
    await expect.element(page.getByText("A loose draft")).not.toBeInTheDocument();
    await expect.element(page.getByText("A launch draft")).toBeVisible();
    await expect.element(chatRow("Write the release notes")).toBeVisible();
  }
  expect(localStorage.getItem("t3code:home:sidebar-hidden-spaces")).toContain(NO_SPACE);
  await using _reopened = await openApp("/");
  await expect.element(filterButton("Projects · Site launch")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await showEverySpace("Projects · Site launch");
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  await expect.element(filterButton("Projects")).toBeVisible();
});

it("ticks every space by default and unticks like the environments list", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(twoSpaces(), options);
  await using _app = await openApp("/");
  await userEvent.click(filterButton("Projects"));
  const fold = page.getByRole("button", { name: "All spaces", exact: true });
  await expect.element(fold).toHaveAttribute("aria-expanded", "false");
  await expect.element(page.getByRole("option", { name: /Site launch/ })).not.toBeInTheDocument();
  await userEvent.click(fold);
  const names = ["All spaces", "Garden", "Site launch", "Taxes", "Chats without a space"];
  for (const name of names) await expect.element(spaceBox(name)).toBeChecked();

  await userEvent.click(spaceBox("Garden"));
  await expect.element(spaceBox("All spaces")).toBePartiallyChecked();
  await expect.element(spaceBox("Site launch")).toBeChecked();
  await expect.element(chatRow("Plan the beds")).not.toBeInTheDocument();
  await expect.element(chatRow("Write the release notes")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).toBeVisible();

  await userEvent.click(spaceBox("All spaces"));
  for (const name of names) await expect.element(spaceBox(name)).toBeChecked();
  await expect.element(chatRow("Plan the beds")).toBeVisible();

  await userEvent.click(spaceBox("All spaces"));
  for (const name of names) await expect.element(spaceBox(name)).not.toBeChecked();
  await expect.element(filterButton("Projects · No spaces")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await expect.element(chatRow("Write the release notes")).not.toBeInTheDocument();

  await userEvent.click(spaceBox("Garden"));
  await userEvent.click(spaceBox("Site launch"));
  await expect.element(filterButton("Projects · 2 spaces")).toBeVisible();
  await expect.element(chatRow("Plan the beds")).toBeVisible();
  await expect.element(chatRow("Write the release notes")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
});

it("leaves spaces out of the filter menu when there are none", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment([questionThread], options);
  await using _app = await openApp("/");
  await userEvent.click(filterButton("Projects"));
  await expect
    .element(page.getByRole("button", { name: "All projects", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "All spaces", exact: true }))
    .not.toBeInTheDocument();
});

it("combines a space with a project, and clears each on its own", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  await showOnly("Projects", "Site launch");
  await clickProjectBox("Projects · Site launch", "render");
  await expect.element(filterButton("Projects: docs · Site launch")).toBeVisible();
  await expect.element(chatRow("Write the release notes")).toBeVisible();
  await expect.element(chatRow("Refactor the login page")).not.toBeInTheDocument();
  await clickProjectBox("Projects: docs · Site launch", "All projects");
  await expect.element(chatRow("Refactor the login page")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await showEverySpace("Projects · Site launch");
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
});

it("keeps a space picked beside an outside chat, and ticks the space of a chat opened later", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp(`/${ENVIRONMENT_ID}/loose`);
  const open = (threadId: string) =>
    app.router.navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: ENVIRONMENT_ID, threadId },
    });
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  await showOnly("Projects", "Site launch");
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await open("notes");
  await expect.element(filterButton("Projects · Site launch")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await open("tax");
  await expect.element(filterButton("Projects · 2 spaces")).toBeVisible();
  await expect.element(chatRow("Write the release notes")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await open("loose");
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
});

it("counts older settled chats unless chats without a space are hidden", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  const actual = vi.mocked(shelfHooks.useOlderSettledShelf).getMockImplementation()!;
  using _shelf = vi.spyOn(shelfHooks, "useOlderSettledShelf").mockImplementation((input) => ({
    ...actual(input),
    unloadedCount: () => (input.scopes.length > 0 ? 40 : 0),
  }));
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  await expect.element(bar("settled")).toHaveTextContent("Settled42");
  await openSpaceBoxes("Projects");
  await userEvent.click(spaceBox("Taxes"));
  await expect.element(bar("settled")).toHaveTextContent("Settled41");
  await userEvent.click(spaceBox("All spaces"));
  await closeFilter();
  await showOnly("Projects", "Site launch");
  await expect.element(bar("settled")).toHaveTextContent("Settled1");
  await userEvent.click(bar("settled").getByRole("button"));
  const settled = shelf("settled");
  await expect.element(settled.getByText("Taxes")).not.toBeInTheDocument();
  await userEvent.click(settled.getByRole("button", { name: /^Site launch/ }));
  await expect.element(chatRow("Buy the domain")).toBeVisible();
});

it.each(["button", "shortcut"])("starts a new chat in the filtered space by %s", async (way) => {
  await page.viewport(1280, 900);
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  using _filter = unfiltered();
  using launched = recordRpc(ORCHESTRATION_V2_WS_METHODS.launchThread);
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using app = await openApp(`/${ENVIRONMENT_ID}/notes`);
  await showOnly("Projects", "Site launch");
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  if (way === "button") {
    const newThread = page.getByRole("button", { name: /^New thread/ }).first();
    await userEvent.hover(newThread);
    await vi.waitFor(() => {
      const tooltip = page.getByText(/^New thread in current project/).element();
      expect(boxOf(tooltip).top).toBeGreaterThan(boxOf(newThread.element()).bottom);
    });
    await userEvent.click(newThread);
  } else {
    await userEvent.keyboard("{Control>}{Shift>}o{/Shift}{/Control}");
  }
  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/draft\//));
  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.type(page.getByTestId("composer-editor"), `Sent by ${way}`);
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(launched.calls).toContainEqual(
      expect.objectContaining({
        projectId: docs,
        group: expect.objectContaining({ id: "launch" }),
      }),
    ),
  );
});

it("shows every chat when the remembered filter is damaged", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  localStorage.setItem(
    "t3code:home:sidebar-hidden-spaces",
    JSON.stringify({ state: { hiddenKeys: null }, version: 0 }),
  );
  await useHiddenSpacesStore.persist.rehydrate();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  await expect.element(filterButton("Projects")).toBeVisible();
});

it("shows every chat when the remembered space is gone", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  useHiddenSpacesStore.setState({ hiddenKeys: ["deleted-space"] });
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  await expect.element(filterButton("Projects")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
});

it("offers a way back when a space has only settled chats", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  useHiddenSpacesStore.setState({ hiddenKeys: ["launch", NO_SPACE] });
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  await expect.element(page.getByText("No active chats in the selected spaces")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Show all spaces" }));
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
});

it("searches only the filtered space", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using searches = recordRpc(ORCHESTRATION_V2_WS_METHODS.searchThreads);
  using _environment = installFakeEnvironment(
    [...spaceThreads(), { ...threadWithHistory("outside", 1), title: "Release the budgie" }],
    options,
  );
  await using _app = await openApp("/");
  const search = page.getByRole("combobox", { name: "Search threads" });
  await showOnly("Projects", "Site launch");
  await userEvent.fill(search, "release");
  await expect.element(page.getByRole("option", { name: /Write the release notes/ })).toBeVisible();
  await expect
    .element(page.getByRole("option", { name: /Release the budgie/ }))
    .not.toBeInTheDocument();
  await vi.waitFor(() =>
    expect(searches.calls).toContainEqual(
      expect.objectContaining({ projectIds: expect.arrayContaining([docs]) }),
    ),
  );
});

it.each([
  { open: "beds", joins: "garden" },
  { open: "loose", joins: null },
])("with two spaces ticked and $open open, a new chat joins $joins", async (scenario) => {
  await page.viewport(1280, 900);
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(twoSpaces(), options);
  await using app = await openApp(`/${ENVIRONMENT_ID}/${scenario.open}`);
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  await showOnly("Projects", "Site launch", "Garden");
  await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
  await userEvent.keyboard("{Control>}{Shift>}o{/Shift}{/Control}");
  if (scenario.joins === null) {
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(app.router.state.location.pathname).toBe(`/${ENVIRONMENT_ID}/loose`);
    return;
  }
  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/draft\//));
  const draftId = DraftId.make(app.router.state.location.pathname.split("/").at(-1)!);
  expect(useComposerDraftStore.getState().getDraftSession(draftId)?.group?.id).toBe(scenario.joins);
});

it("starts an ordinary chat while chats without a space are shown", async () => {
  await page.viewport(1280, 900);
  using _platform = vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
  using _filter = unfiltered();
  useHiddenSpacesStore.setState({ hiddenKeys: ["garden"] });
  using _environment = installFakeEnvironment(twoSpaces(), options);
  await using app = await openApp(`/${ENVIRONMENT_ID}/notes`);
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  await userEvent.keyboard("{Control>}{Shift>}o{/Shift}{/Control}");
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(app.router.state.location.pathname).toBe(`/${ENVIRONMENT_ID}/notes`);
});

it("can hide chats without a space before any are loaded", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment([grouped(questionThread)], options);
  await using _app = await openApp("/");
  await openSpaceBoxes("Projects");
  await userEvent.click(spaceBox("Chats without a space"));
  await expect.element(spaceBox("Chats without a space")).not.toBeChecked();
  await expect.element(spaceBox("All spaces")).toBePartiallyChecked();
});

it("colours the filter button while a space or project filter is on", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  const background = (name: string) =>
    getComputedStyle(filterButton(name).element()).backgroundColor;
  await expect.element(filterButton("Projects")).toBeVisible();
  const plain = background("Projects");
  useHiddenSpacesStore.setState({ hiddenKeys: [NO_SPACE] });
  await expect.element(filterButton("Projects · 2 spaces")).toBeVisible();
  await expect.poll(() => background("Projects · 2 spaces")).not.toBe(plain);
  const funnel = filterButton("Projects · 2 spaces").element().querySelector("svg")!;
  const newChat = page.getByRole("button", { name: "New thread", exact: true }).element();
  expect(getComputedStyle(funnel).color).not.toBe(
    getComputedStyle(newChat.querySelector("svg")!).color,
  );
  await expect.element(page.getByText("2 spaces", { exact: true })).not.toBeInTheDocument();
  useHiddenSpacesStore.setState({ hiddenKeys: [] });
  await expect.poll(() => background("Projects")).toBe(plain);
  await userEvent.click(projectRow("docs"));
  await expect.poll(() => background("Projects: docs")).not.toBe(plain);
});

it("ticks every project by default and unticks like the environments list", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  const ticks = () =>
    ["All projects", "docs", "render"].map((name) =>
      projectBox(name).element().getAttribute("aria-selected"),
    );
  const partial = () =>
    projectBox("All projects")
      .element()
      .querySelector("[data-slot=checkbox]")!
      .hasAttribute("data-indeterminate");
  {
    await using _app = await openApp("/");
    await userEvent.click(filterButton("Projects"));
    const fold = page.getByRole("button", { name: "All projects", exact: true });
    await expect.element(fold).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(fold);
    await expect.element(projectBox("docs")).toBeVisible();
    expect(ticks()).toEqual(["true", "true", "true"]);
    expect(partial()).toBe(false);

    await userEvent.click(projectBox("render"));
    await expect.poll(ticks).toEqual(["false", "true", "false"]);
    expect(partial()).toBe(true);
    await expect.element(chatRow("Unrelated chat")).not.toBeInTheDocument();
    await expect.element(chatRow("Write the release notes")).toBeVisible();
    await expect.element(projectRow("docs")).toHaveAttribute("aria-pressed", "true");
  }
  {
    await using _reopened = await openApp("/");
    await userEvent.click(filterButton("Projects: docs"));
    await expect.element(projectBox("render")).toHaveAttribute("aria-selected", "false");
    await userEvent.click(projectBox("All projects"));
    await expect.poll(ticks).toEqual(["true", "true", "true"]);
    await userEvent.click(projectBox("All projects"));
    await expect.poll(ticks).toEqual(["false", "false", "false"]);
    expect(partial()).toBe(false);
    await userEvent.keyboard("{Escape}");
    await expect.element(filterButton("Projects: No projects")).toBeVisible();
    await expect.element(page.getByText("No threads in the selected projects")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Show all projects" }));
    await expect.element(chatRow("Unrelated chat")).toBeVisible();
    await expect.element(filterButton("Projects")).toBeVisible();
  }
});

it("still searches, adds and opens settings for projects from the filter menu", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), threeProjects);
  {
    await using _app = await openApp("/");
    await userEvent.click(filterButton("Projects"));
    await userEvent.fill(page.getByPlaceholder("Search projects..."), "gard");
    await expect.element(projectBox("garden")).toBeVisible();
    await expect.element(projectBox("docs")).not.toBeInTheDocument();
    await userEvent.clear(page.getByPlaceholder("Search projects..."));
    await expect.element(projectBox("docs")).toBeVisible();
    await userEvent.hover(projectBox("garden"));
    await userEvent.click(page.getByTitle("Project settings for garden"));
    await expect.element(page.getByPlaceholder("Search projects...")).not.toBeInTheDocument();
    expect(useUiStateStore.getState().sidebarExcludedProjectKeys).toEqual([]);
  }
  await using _reopened = await openApp("/");
  await userEvent.click(filterButton("Projects"));
  await userEvent.click(page.getByRole("button", { name: "Add project", exact: true }));
  await expect.element(page.getByPlaceholder("Search projects...")).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
});

it("lists each filter with its name on its own line when hovering the filter button", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  useHiddenSpacesStore.setState({ hiddenKeys: [NO_SPACE, "taxes"] });
  await userEvent.click(projectRow("docs"));
  await userEvent.hover(filterButton("Projects: docs · Site launch"));
  const project = page.getByText("Projects: docs", { exact: true });
  await expect.element(project).toBeVisible();
  const space = project.element().nextElementSibling!;
  expect(space.textContent).toBe("Spaces: Site launch");
  expect(space.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    project.element().getBoundingClientRect().bottom,
  );
  useUiStateStore.setState({ sidebarExcludedProjectKeys: [] });
  await expect.element(page.getByText("Projects: All projects", { exact: true })).toBeVisible();
});

it("resets projects, spaces and environments with one row in the filter menu", async () => {
  await page.viewport(1280, 900);
  using _filter = unfiltered();
  using _environment = installFakeEnvironment(spaceThreads(), options);
  await using _app = await openApp("/");
  const reset = page.getByRole("button", { name: "Reset filters", exact: true });
  await userEvent.click(filterButton("Projects"));
  await expect.element(page.getByRole("button", { name: "Add project" })).toBeVisible();
  await expect.element(reset).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");

  await userEvent.click(projectRow("docs"));
  useHiddenSpacesStore.setState({ hiddenKeys: [NO_SPACE, "taxes"] });
  useUiStateStore.setState({ sidebarExcludedEnvironmentIds: [ENVIRONMENT_ID] });
  await userEvent.click(page.getByRole("combobox", { name: /^Projects.*No environments$/ }));
  await userEvent.click(reset);
  await expect.element(reset).not.toBeInTheDocument();
  await expect.element(filterButton("Projects")).toBeVisible();
  await expect.element(chatRow("Unrelated chat")).toBeVisible();
  expect(useHiddenSpacesStore.getState().hiddenKeys).toEqual([]);
  expect(useUiStateStore.getState()).toMatchObject({
    sidebarExcludedProjectKeys: [],
    sidebarExcludedEnvironmentIds: [],
  });
});

const timedNow = Date.parse("2026-03-18T12:00:00.000Z");
const minutesAgo = (minutes: number) => DateTime.makeUnsafe(timedNow - minutes * 60_000);
const fixedClock = () => {
  vi.setSystemTime(timedNow);
  return { [Symbol.dispose]: () => void vi.useRealTimers() };
};
const rowText = (title: string, text: string | RegExp) => chatRow(title).getByText(text);
const timedChats = (state: "running" | "finished" | "opened") => {
  const shell = {
    lastVisitedAt: minutesAgo(state === "opened" ? 0 : 400),
    latestRunStartedAt: minutesAgo(10),
    ...(state === "running"
      ? {
          status: "running" as const,
          activeRunId: RunId.make("run-timed"),
          activityRunStatus: "running" as const,
          activityRunStartedAt: minutesAgo(312),
          latestRunCompletedAt: null,
        }
      : {
          status: "completed" as const,
          activityRunStartedAt: null,
          latestRunCompletedAt: minutesAgo(2),
        }),
    latestRunId: RunId.make("run-timed"),
  };
  return [
    grouped({ ...threadWithHistory("in-space", 1), title: "Chat in a space" }, shell),
    { ...threadWithHistory("outside", 1), title: "Chat outside", shell },
    grouped({ ...threadWithHistory("idle", 1), title: "Idle chat" }),
    { ...threadWithHistory("other", 1), title: "Other chat" },
  ];
};
const timedTitles = ["Chat in a space", "Chat outside"];
const openWorkingShelf = async () => {
  const shelf = page.getByRole("button", { name: /^Working/ });
  await expect.element(shelf).toBeVisible();
  if (shelf.element().getAttribute("aria-expanded") !== "true") await userEvent.click(shelf);
};

it("times a running job on every row, then keeps its total until the chat is opened", async () => {
  using _clock = fixedClock();
  await page.viewport(1280, 900);
  useRunStartsStore.setState({ starts: {} });
  using _running = installFakeEnvironment(timedChats("running"), options);
  await using _app = await openApp("/");
  using _tracking = { [Symbol.dispose]: startRunTimeTracking(appAtomRegistry) };

  await openWorkingShelf();
  for (const title of timedTitles) {
    await expect.element(rowText(title, "5h 12m")).toBeVisible();
    await expect.element(rowText(title, "Working")).not.toBeInTheDocument();
    await expect.element(chatRow(title)).toHaveAccessibleName(/Working/);
  }
  await expect.element(chatRow("Idle chat")).toBeVisible();
  await expect.element(rowText("Idle chat", /^\d+[hms]/)).not.toBeInTheDocument();

  using _finished = installFakeEnvironment(timedChats("finished"), options);
  for (const title of timedTitles) {
    await expect.element(rowText(title, "5h 10m")).toBeVisible();
    await expect.element(rowText(title, "Done")).not.toBeInTheDocument();
    await expect.element(chatRow(title)).toHaveAccessibleName(/Done/);
  }

  using _opened = installFakeEnvironment(timedChats("opened"), options);
  for (const title of timedTitles) {
    await expect.element(rowText(title, "5h 10m")).not.toBeInTheDocument();
  }
});

const spinTimings = (title: string) =>
  chatRow(title)
    .element()
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSAnimation && animation.animationName === "spin")
    .map((animation) => {
      const { duration, easing, iterations } = animation.effect!.getTiming();
      const frameEasing = (animation.effect as KeyframeEffect).getKeyframes()[0]!.easing;
      return { duration, easing, iterations, frameEasing, playState: animation.playState };
    });

it("turns the working icon slowly and smoothly and keeps the finished one still", async () => {
  using _clock = fixedClock();
  await page.viewport(1280, 900);
  using _running = installFakeEnvironment(timedChats("running"), options);
  await using _app = await openApp("/");
  await openWorkingShelf();
  for (const title of timedTitles) {
    await expect.element(chatRow(title)).toHaveAccessibleName(/Working/);
    chatRow(title).element().scrollIntoView({ block: "center" });
    await expect
      .poll(() => spinTimings(title))
      .toEqual([
        {
          duration: 6000,
          easing: "linear",
          iterations: Infinity,
          frameEasing: "linear",
          playState: "running",
        },
      ]);
  }

  using _finished = installFakeEnvironment(timedChats("finished"), options);
  for (const title of timedTitles) {
    await expect.element(chatRow(title)).toHaveAccessibleName(/Done/);
    expect(spinTimings(title)).toEqual([]);
  }
});

it("shows only the check when the job's start was never seen", async () => {
  using _clock = fixedClock();
  await page.viewport(1280, 900);
  useRunStartsStore.setState({ starts: {} });
  using _environment = installFakeEnvironment(timedChats("finished"), options);
  await using _app = await openApp("/");
  await expect.element(chatRow("Chat outside")).toHaveAccessibleName(/Done/);
  await expect.element(rowText("Chat outside", /^\d+[hms]/)).not.toBeInTheDocument();
});
