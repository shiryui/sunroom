import { expect, it } from "vite-plus/test";

import { groupSkillsBySource, skillCardName } from "./skillSource";

const skill = (name: string, scope = "user") => ({
  name,
  scope,
  path: `/skills/${name}/SKILL.md`,
  enabled: true,
});

it("gives each plugin its own group, in name order, and keeps other skills by scope", () => {
  const groups = groupSkillsBySource([
    skill("pstack:bro"),
    skill("ecc:plan"),
    skill("wiki-lint", "project"),
    skill("ecc:aside"),
    skill("make-chart"),
  ]);
  expect(groups.project.map(({ name }) => name)).toEqual(["wiki-lint"]);
  expect(groups.everywhere.map(({ name }) => name)).toEqual(["make-chart"]);
  expect(
    groups.plugins.map(([plugin, skills]) => [plugin, skills.map(({ name }) => name)]),
  ).toEqual([
    ["ecc", ["ecc:plan", "ecc:aside"]],
    ["pstack", ["pstack:bro"]],
  ]);
});

it("drops the plugin from a card's name, but keeps a name the skill chose for itself", () => {
  expect(skillCardName({ name: "ecc:code-review" })).toBe("code-review");
  expect(skillCardName({ name: "ecc:plan", displayName: "Plan a change" })).toBe("Plan a change");
  expect(skillCardName({ name: "make-chart" })).toBe("make-chart");
});
