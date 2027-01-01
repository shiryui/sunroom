import { ProjectId } from "@t3tools/contracts/baseSchemas";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  dispatchedCommands,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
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

const skill = (name: string, description: string, scope: "user" | "project") => ({
  name,
  description,
  path: `/skills/${scope}/${name}/SKILL.md`,
  scope,
  enabled: true,
});

const personal = skill("make-chart", "Draws a chart from a table", "user");
const plugin = skill("design:critique", "Reviews a design", "user");
const hidden = { ...skill("internal-helper", "Not for people", "user"), userInvocable: false };
const folder = (cwd: string, skills: ReadonlyArray<ReturnType<typeof skill>>) => ({
  cwd,
  checkedAt: "2026-03-17T19:12:28.000Z",
  slashCommands: [],
  skills,
});

const claude = () => ({
  ...CLAUDE_PROVIDER,
  workspaceSnapshots: [
    folder("/workspace/render", [
      personal,
      plugin,
      hidden,
      skill("release-notes", "Writes the release notes", "project"),
    ]),
    folder("/workspace/docs", [personal, skill("spell-check", "Fixes the spelling", "project")]),
  ],
});
const codex = () => ({
  ...CODEX_PROVIDER,
  workspaceSnapshots: [folder("/workspace/render", [skill("codex-only", "For Codex", "user")])],
});

const cards = () =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .elements()
    .map((card) => card.querySelector("span span")?.textContent);

const pluginHeading = (plugin: string) =>
  page.getByRole("heading", { name: new RegExp(`^${plugin}`) });
const pluginButton = (plugin: string) => pluginHeading(plugin).getByRole("button");

it("lists each project's skills in groups and searches them", async () => {
  await page.viewport(1280, 900);
  const docs = ProjectId.make("project-docs");
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)], {
    providers: [claude()],
    extraProjects: [{ id: docs, title: "docs" }],
  });
  await using app = await openApp("/");

  await userEvent.click(page.getByRole("link", { name: "Skills", exact: true }));
  await vi.waitFor(() => expect(app.router.state.location.pathname).toBe("/skills"));
  await expect
    .element(page.getByRole("link", { name: "Skills", exact: true }))
    .toHaveAttribute("aria-current", "page");

  await userEvent.click(page.getByRole("combobox", { name: "Project" }));
  await userEvent.click(page.getByRole("option", { name: "render" }));
  await expect
    .element(
      page.getByRole("region", { name: "Only in render" }).getByText("Writes the release notes"),
    )
    .toBeVisible();
  await expect
    .element(
      page
        .getByRole("region", { name: "In every project" })
        .getByText("Draws a chart from a table"),
    )
    .toBeVisible();
  await expect.element(pluginHeading("design")).toBeVisible();
  expect(cards()).toHaveLength(2);

  const search = page.getByRole("searchbox", { name: "Search skills" });
  await userEvent.type(search, "chart");
  await vi.waitFor(() => expect(cards()).toHaveLength(1));
  await userEvent.fill(search, "zzzz");
  await expect.element(page.getByText("No skills match your search.")).toBeVisible();
  await userEvent.clear(search);

  await userEvent.click(page.getByRole("combobox", { name: "Project" }));
  await userEvent.click(page.getByRole("option", { name: "docs" }));
  await expect
    .element(page.getByRole("region", { name: "Only in docs" }).getByText("Fixes the spelling"))
    .toBeVisible();
  await expect.element(page.getByText("Writes the release notes")).not.toBeInTheDocument();
});

it("opens an unsent chat with the skill and the agent that has it", async () => {
  await page.viewport(1280, 900);
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)], {
    providers: [codex(), claude()],
    acceptCommands: true,
  });
  await using app = await openApp("/skills");

  await userEvent.click(page.getByRole("combobox", { name: "Agent" }));
  await userEvent.click(page.getByRole("option", { name: /Claude/ }));
  await userEvent.click(page.getByRole("button", { name: /^release-notes/ }));
  await userEvent.click(page.getByRole("button", { name: "Start chat" }));

  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("release-notes");
  await expect.element(page.getByText("Opus 4.6").first()).toBeVisible();
  expect(app.router.state.location.pathname).toMatch(/^\/draft\//);
  expect(dispatchedCommands()).toEqual([]);
});

const full = 'Checks a page for typos. Use this skill when the user says "proofread this".';
const installSkills = (skills: ReadonlyArray<ReturnType<typeof skill>>) =>
  installFakeEnvironment([threadWithHistory("done", 1)], {
    providers: [{ ...CLAUDE_PROVIDER, workspaceSnapshots: [folder("/workspace/render", skills)] }],
    acceptCommands: true,
  });
const boxOf = (element: Element) => element.getBoundingClientRect();
const card = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}( |$)`) });

it("opens a skill's full description under its row and keeps every card in place", async () => {
  await page.viewport(1500, 900);
  using _environment = installSkills([
    skill("a-one", "First", "project"),
    skill("b-two", full, "project"),
    skill("c-three", "Third", "project"),
    skill("d-four", "Fourth", "project"),
  ]);
  await using app = await openApp("/skills");
  const names = ["a-one", "b-two", "c-three"];
  await expect.element(card("b-two")).toBeVisible();
  const tops = () => names.map((name) => boxOf(card(name).element()).top);
  const before = tops();
  expect(new Set(before).size).toBe(1);

  await userEvent.click(card("b-two"));
  const panel = page.getByRole("region", { name: "b-two" });
  await expect.element(panel.getByText(full)).toBeVisible();
  expect(tops()).toEqual(before);
  expect(boxOf(panel.element()).top).toBeGreaterThan(boxOf(card("c-three").element()).bottom);
  expect(boxOf(panel.element()).bottom).toBeLessThanOrEqual(boxOf(card("d-four").element()).top);

  await userEvent.click(card("a-one"));
  await expect.element(page.getByRole("region", { name: "a-one" })).toBeVisible();
  await expect.element(panel).not.toBeInTheDocument();
  await userEvent.click(card("a-one"));
  await expect.element(page.getByRole("region", { name: "a-one" })).not.toBeInTheDocument();

  await userEvent.click(card("b-two"));
  await userEvent.click(panel.getByRole("button", { name: "Start chat" }));
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("b-two");
  expect(app.router.state.location.pathname).toMatch(/^\/draft\//);
});

const motions = () =>
  document
    .getAnimations()
    .filter(
      ({ effect }) =>
        effect instanceof KeyframeEffect &&
        effect.target?.matches("[data-skill-panel], [data-skill-pointer]"),
    );
const pauseMotion = () => motions().forEach((motion) => motion.pause());
const moveTo = (share: number) =>
  motions().forEach((motion) => {
    motion.currentTime = share * Number(motion.effect!.getTiming().duration);
  });
const finishMotion = () => motions().forEach((motion) => motion.finish());
const STEPS = Array.from({ length: 21 }, (_, index) => index / 20);

function sampleMotion(read: () => number) {
  pauseMotion();
  const values = STEPS.map((share) => {
    moveTo(share);
    return read();
  });
  finishMotion();
  return values;
}

const biggestStep = (values: number[]) =>
  Math.max(...values.slice(1).map((value, index) => Math.abs(value - values[index]!)));
const settle = () => vi.waitFor(() => expect(motions()).toHaveLength(0));
const click = (name: string) => (card(name).element() as HTMLElement).click();

it.each([390, 1500])("slides the skills below a panel without a jump, at %ipx", async (width) => {
  await page.viewport(width, 1600);
  using _environment = installSkills(
    ["a-one", "b-two", "c-three", "d-four"].map((name) => skill(name, full, "project")),
  );
  await using _app = await openApp("/skills");
  const below = () => boxOf(card("d-four").element()).top;
  await expect.element(card("d-four")).toBeVisible();
  const closed = below();

  click("c-three");
  const opening = sampleMotion(below);
  expect(opening[0]).toBeCloseTo(closed, 0);
  expect(opening.at(-1)! - closed).toBeGreaterThan(60);
  expect(biggestStep(opening)).toBeLessThan((opening.at(-1)! - closed) / 2);

  await settle();
  click("c-three");
  finishMotion();
  await vi.waitFor(() => expect(document.querySelector("[data-skill-panel]")).toBeNull());
  expect(below()).toBeCloseTo(closed, 0);
});

it("hands the open panel over to a neighbour and slides its pointer across", async () => {
  await page.viewport(1500, 900);
  using _environment = installSkills([
    skill("a-one", full, "project"),
    skill("b-two", full.repeat(8), "project"),
    skill("c-three", "Third", "project"),
  ]);
  await using _app = await openApp("/skills");
  await expect.element(card("a-one")).toBeVisible();
  click("a-one");
  finishMotion();
  await settle();
  const panels = () => document.querySelectorAll<HTMLElement>("[data-skill-panel]");
  const pointerX = () => boxOf(document.querySelector("[data-skill-pointer]")!).left;
  const height = boxOf(panels()[0]!).height;
  const startX = pointerX();

  click("b-two");
  expect(panels()).toHaveLength(1);
  expect(boxOf(panels()[0]!).height).toBeCloseTo(height, 0);
  expect(pointerX()).toBeCloseTo(startX, 0);
  const slide = sampleMotion(pointerX);
  expect(slide.at(-1)! - startX).toBeGreaterThan(200);
  expect(boxOf(panels()[0]!).height).toBeGreaterThan(height + 20);

  click("b-two");
  click("c-three");
  click("a-one");
  finishMotion();
  await settle();
  expect(panels()).toHaveLength(1);
  await expect.element(page.getByRole("region", { name: "a-one" })).toBeVisible();
});

it.each([390, 1500])("holds the clicked card still as another closes, at %ipx", async (width) => {
  await page.viewport(width, 900);
  const long = "Reads a long page and explains every part of it. ".repeat(12);
  using _environment = installSkills(
    Array.from({ length: 30 }, (_, index) =>
      skill(`skill-${String(index).padStart(2, "0")}`, long, "project"),
    ),
  );
  await using _app = await openApp("/skills");
  await expect.element(card("skill-00")).toBeVisible();
  const scroller = document.querySelector("[data-skills-scroller]")!;
  const topOf = (name: string) => () => boxOf(card(name).element()).top;
  const start = width === 390 ? "skill-04" : "skill-12";
  const next = width === 390 ? "skill-05" : "skill-15";
  click(start);
  finishMotion();
  await settle();
  scroller.scrollTop += topOf(next)() - boxOf(scroller).top - 250;
  const top = topOf(next)();
  click(next);
  pauseMotion();
  for (const share of STEPS) {
    moveTo(share);
    await vi.waitFor(() => expect(Math.abs(topOf(next)() - top)).toBeLessThan(2));
  }
  finishMotion();
  await settle();

  const last = "skill-29";
  card(last).element().scrollIntoView({ block: "end" });
  click(last);
  finishMotion();
  await vi.waitFor(() =>
    expect(boxOf(page.getByRole("region", { name: last }).element()).bottom).toBeLessThan(
      boxOf(scroller).bottom + 1,
    ),
  );
});

it("says when the agent has no skills", async () => {
  using _environment = installFakeEnvironment([threadWithHistory("done", 1)], {
    providers: [{ ...CLAUDE_PROVIDER, workspaceSnapshots: [folder("/workspace/render", [])] }],
  });
  await using _app = await openApp("/skills");
  await expect.element(page.getByText("Claude has no skills here.")).toBeVisible();
});

it("folds each plugin's skills under its own name and remembers which ones are open", async () => {
  await page.viewport(1280, 900);
  localStorage.removeItem("t3code:home:skills-open-plugins");
  using _environment = installSkills([
    skill("pstack:bro", "Says it plainly", "user"),
    skill("ecc:aside", "Answers a side question", "user"),
    skill("ecc:plan", "Plans a change", "user"),
  ]);
  {
    await using _app = await openApp("/skills");
    await expect.element(pluginButton("ecc")).toHaveAttribute("aria-expanded", "false");
    await expect.element(pluginButton("pstack")).toHaveAttribute("aria-expanded", "false");
    expect(cards()).toEqual([]);

    await userEvent.click(pluginButton("ecc"));
    await vi.waitFor(() => expect(cards()).toEqual(["aside", "plan"]));
    await userEvent.click(card("plan"));
    await expect.element(page.getByRole("region", { name: "plan" })).toBeVisible();

    await userEvent.click(pluginButton("ecc"));
    expect(cards()).toEqual([]);
    await userEvent.click(pluginButton("ecc"));
    await vi.waitFor(() => expect(cards()).toEqual(["aside", "plan"]));
    await expect.element(page.getByRole("region", { name: "plan" })).not.toBeInTheDocument();
  }

  await using _reopened = await openApp("/skills");
  await expect.element(pluginButton("ecc")).toHaveAttribute("aria-expanded", "true");
  await expect.element(pluginButton("pstack")).toHaveAttribute("aria-expanded", "false");
});

it("shows matches inside folded plugins while searching, then folds them again", async () => {
  await page.viewport(1280, 900);
  localStorage.removeItem("t3code:home:skills-open-plugins");
  using _environment = installSkills([
    skill("pstack:bro", "Says it plainly", "user"),
    skill("ecc:plan", "Arranges a change", "user"),
  ]);
  await using _app = await openApp("/skills");
  const search = page.getByRole("searchbox", { name: "Search skills" });
  await userEvent.type(search, "plainly");
  await vi.waitFor(() => expect(cards()).toEqual(["bro"]));
  await expect.element(pluginHeading("ecc")).not.toBeInTheDocument();

  await userEvent.clear(search);
  await expect.element(pluginButton("pstack")).toHaveAttribute("aria-expanded", "false");
  expect(cards()).toEqual([]);
});

it("keeps a long plugin's name on screen and stays beside it after folding", async () => {
  await page.viewport(1280, 900);
  localStorage.setItem("t3code:home:skills-open-plugins", JSON.stringify(["ecc"]));
  using _environment = installSkills([
    ...Array.from({ length: 90 }, (_, index) => skill(`ecc:skill-${index}`, "One of many", "user")),
    skill("pstack:bro", "Says it plainly", "user"),
  ]);
  await using _app = await openApp("/skills");
  await expect.element(card("skill-89")).toBeInTheDocument();
  card("skill-60").element().scrollIntoView({ block: "center" });
  await expect.element(pluginButton("ecc")).toBeInViewport();

  await userEvent.click(pluginButton("ecc"));
  await expect.element(pluginButton("ecc")).toHaveAttribute("aria-expanded", "false");
  await expect.element(pluginButton("ecc")).toBeInViewport();
  await expect.element(pluginButton("pstack")).toBeInViewport();
});
