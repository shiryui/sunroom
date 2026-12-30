import { expect, it } from "vite-plus/test";

import { summarizeSkill } from "./skillSummary";

it("keeps what a skill does and drops when the agent should use it", () => {
  expect(
    summarizeSkill('Finds missing links between pages. Use this skill when the user says "link".'),
  ).toBe("Finds missing links between pages.");
  expect(summarizeSkill("Draws charts. Also triggers on tables.")).toBe("Draws charts.");
  expect(summarizeSkill("Use for any question about a codebase.")).toBe(
    "Use for any question about a codebase.",
  );
  expect(summarizeSkill("Plans a trip. Users pick the dates.")).toBe(
    "Plans a trip. Users pick the dates.",
  );
});
