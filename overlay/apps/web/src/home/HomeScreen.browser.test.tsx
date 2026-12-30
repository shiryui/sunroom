import {
  NodeId,
  ProjectId,
  ProviderSessionId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  dispatchedCommands,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
  type FakeThread,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
import { DraftId, useComposerDraftStore } from "../composerDraftStore";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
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

const approvalThread = (name: string, title: string, prompt: string, askedAt: string) =>
  waitingThread({
    name,
    title,
    kind: "command",
    askedAt,
    request: { type: "approval_request", prompt },
  });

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

const runningThread: FakeThread = {
  ...threadWithHistory("running", 1),
  title: "Refactor the login page",
  shell: { status: "running" },
};

const responses = () =>
  dispatchedCommands().filter((command) => command.type === "runtime-request.respond");

it("answers the chosen thread when several wait", async () => {
  using _environment = installFakeEnvironment(
    [
      approvalThread("newer", "Publish the site", "npm publish", "2026-03-17T19:30:00.000Z"),
      questionThread,
      approvalThread("older", "Clean the build", "rm -rf dist", "2026-03-17T19:10:00.000Z"),
      runningThread,
      { ...threadWithHistory("done", 1), title: "Write the release notes" },
    ],
    { acceptCommands: true },
  );
  await using app = await openApp("/");

  const needsYou = page.getByRole("region", { name: "Needs you" });
  await expect.element(needsYou.getByText("npm publish")).toBeVisible();
  await expect.element(needsYou.getByText("rm -rf dist")).toBeVisible();
  await expect.element(needsYou.getByRole("button", { name: /Blue/ })).toBeVisible();
  expect(
    needsYou
      .getByRole("article")
      .elements()
      .map((card) => card.ariaLabel),
  ).toEqual(["Clean the build", "Pick a chart colour", "Publish the site"]);
  await expect
    .element(page.getByRole("region", { name: "Running now" }).getByText("Refactor the login page"))
    .toBeVisible();
  await expect
    .element(page.getByRole("region", { name: "Recent" }).getByText("Write the release notes"))
    .toBeVisible();

  const question = page.getByRole("article", { name: "Pick a chart colour" });
  await expect.element(question.getByRole("button", { name: "Send answer" })).toBeDisabled();
  await userEvent.click(question.getByRole("button", { name: /Green/ }));
  await userEvent.click(question.getByRole("button", { name: "Send answer" }));
  await userEvent.click(
    page
      .getByRole("article", { name: "Publish the site" })
      .getByRole("button", { name: "Decline" }),
  );
  await userEvent.click(
    page.getByRole("article", { name: "Clean the build" }).getByRole("button", { name: "Approve" }),
  );

  await vi.waitFor(() =>
    expect(responses()).toEqual([
      expect.objectContaining({
        threadId: "question",
        requestId: "question-request",
        answers: { colour: "Green" },
      }),
      expect.objectContaining({
        threadId: "newer",
        requestId: "newer-request",
        decision: "decline",
      }),
      expect.objectContaining({
        threadId: "older",
        requestId: "older-request",
        decision: "accept",
      }),
    ]),
  );
  expect(app.router.state.location.pathname).toBe("/");
});

it("approves a subagent's request on the subagent's own thread", async () => {
  const parent = ThreadId.make("parent");
  using _environment = installFakeEnvironment(
    [
      { ...threadWithHistory("parent", 1), title: "Ship the update", shell: { status: "running" } },
      waitingThread({
        name: "child",
        title: "Run the tests",
        kind: "command",
        askedAt: "2026-03-17T19:10:00.000Z",
        request: { type: "approval_request", prompt: "npm test" },
        delegatedBy: parent,
      }),
    ],
    { acceptCommands: true },
  );
  await using _app = await openApp("/");

  const card = page.getByRole("article", { name: "Ship the update" });
  await expect.element(card.getByText("npm test")).toBeVisible();
  await userEvent.click(card.getByRole("button", { name: "Approve" }));
  await vi.waitFor(() =>
    expect(responses()).toEqual([
      expect.objectContaining({
        threadId: "child",
        requestId: "child-request",
        decision: "accept",
      }),
    ]),
  );
});

it("starts a new chat from Home and returns through the wordmark", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)]);
  await using app = await openApp("/");

  await expect.element(page.getByText("Nothing is waiting on you.")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "New chat" }));
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  expect(app.router.state.location.pathname).toMatch(/^\/draft\//);

  await userEvent.click(page.getByRole("link", { name: "T3 Code home" }));
  await expect.element(page.getByText("Nothing is waiting on you.")).toBeVisible();
  expect(app.router.state.location.pathname).toBe("/");
});

it("carries the Home message into the new chat without sending it", async () => {
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)], {
    acceptCommands: true,
  });
  await using app = await openApp("/");

  const message = page.getByRole("textbox", { name: "Message for a new chat" });
  const open = page.getByRole("button", { name: "Open as a new chat" });
  await expect.element(open).toBeDisabled();
  await userEvent.type(message, "Tidy the changelog");
  await userEvent.keyboard("{Enter}");

  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Tidy the changelog");
  expect(app.router.state.location.pathname).toMatch(/^\/draft\//);
  expect(dispatchedCommands()).toEqual([]);
});

const makePicture = async (name: string, colour: string) => {
  const canvas = new OffscreenCanvas(40, 40);
  const context = canvas.getContext("2d")!;
  context.fillStyle = colour;
  context.fillRect(0, 0, 40, 40);
  return new File([await canvas.convertToBlob({ type: "image/png" })], name, { type: "image/png" });
};

const transferOf = (files: ReadonlyArray<File>, text = "") => {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  if (text) transfer.setData("text/plain", text);
  return transfer;
};

it("carries pasted, dropped and picked files into the new chat", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)], {
    acceptCommands: true,
  });
  await using app = await openApp("/");
  const message = page.getByRole("textbox", { name: "Message for a new chat" });
  await expect.element(message).toBeVisible();
  const paste = (transfer: DataTransfer) => {
    const event = new ClipboardEvent("paste", {
      clipboardData: transfer,
      bubbles: true,
      cancelable: true,
    });
    message.element().dispatchEvent(event);
    return event.defaultPrevented;
  };

  expect(paste(transferOf([], "just words"))).toBe(false);
  const pictureOfText = await makePicture("word.png", "white");
  expect(paste(transferOf([pictureOfText], "words from a document"))).toBe(false);
  expect(paste(transferOf([await makePicture("red.png", "red")]))).toBe(true);
  await expect.element(page.getByRole("img", { name: "red.png" })).toBeVisible();
  const form = page.getByRole("form", { name: "Start a new chat" });
  form.element().dispatchEvent(
    new DragEvent("drop", {
      dataTransfer: transferOf([await makePicture("blue.png", "blue")]),
      bubbles: true,
      cancelable: true,
    }),
  );
  await expect.element(page.getByRole("img", { name: "blue.png" })).toBeVisible();
  await userEvent.upload(
    document.querySelector<HTMLInputElement>('form input[type="file"]')!,
    new File(["remember the milk"], "notes.txt", { type: "text/plain" }),
  );
  await expect.element(page.getByText("notes.txt")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Remove blue.png" }));
  await expect.element(page.getByRole("img", { name: "blue.png" })).not.toBeInTheDocument();
  await expect.element(message).toHaveFocus();
  await userEvent.keyboard("{Enter}");

  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/^\/draft\//));
  const draftId = DraftId.make(app.router.state.location.pathname.split("/").at(-1)!);
  await vi.waitFor(() => {
    const draft = useComposerDraftStore.getState().getComposerDraft(draftId);
    expect(draft?.images.map(({ name }) => name)).toEqual(["red.png"]);
    expect(draft?.files.map(({ name }) => name)).toEqual(["notes.txt"]);
  });
  expect(dispatchedCommands()).toEqual([]);

  await userEvent.click(page.getByRole("link", { name: "Home", exact: true }));
  await expect.element(message).toBeVisible();
  await expect.element(page.getByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
});

it("sends a typed answer through Other", async () => {
  using _environment = installFakeEnvironment([questionThread], { acceptCommands: true });
  await using _app = await openApp("/");

  const question = page.getByRole("article", { name: "Pick a chart colour" });
  await userEvent.click(question.getByRole("button", { name: "Other…" }));
  await userEvent.type(question.getByRole("textbox"), "Teal");
  await userEvent.click(question.getByRole("button", { name: "Send answer" }));
  await vi.waitFor(() =>
    expect(responses()).toEqual([
      expect.objectContaining({ threadId: "question", answers: { colour: "Teal" } }),
    ]),
  );
});

it("lists waiting chats and filters by project from the sidebar", async () => {
  await page.viewport(1280, 900);
  const docs = ProjectId.make("project-docs");
  using _environment = installFakeEnvironment(
    [
      questionThread,
      { ...threadWithHistory("render-done", 1), title: "Write the release notes" },
      {
        ...threadWithHistory("docs-done", 1),
        title: "Rewrite the guide",
        shell: { projectId: docs },
      },
    ],
    { extraProjects: [{ id: docs, title: "docs" }] },
  );
  await using app = await openApp("/");

  await expect
    .element(page.getByRole("link", { name: "Home", exact: true }))
    .toHaveAttribute("aria-current", "page");

  const sidebar = page.elementLocator(document.querySelector('[data-slot="sidebar"]')!);
  const row = (title: string) => sidebar.getByText(title, { exact: true });
  const docsFilter = sidebar.getByRole("button", { name: "Show only docs" });
  await expect.element(row("Write the release notes")).toBeVisible();
  await userEvent.click(docsFilter);
  await expect.element(docsFilter).toHaveAttribute("aria-pressed", "true");
  await expect.element(row("Rewrite the guide")).toBeVisible();
  await expect.element(row("Write the release notes")).not.toBeInTheDocument();
  await userEvent.click(docsFilter);
  await expect.element(row("Write the release notes")).toBeVisible();

  const needsMe = sidebar.getByRole("region", { name: "Needs me" });
  await userEvent.click(needsMe.getByRole("link", { name: /Pick a chart colour/ }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toMatch(/\/question$/));
  await userEvent.click(page.getByRole("link", { name: "Home", exact: true }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/"));
});
