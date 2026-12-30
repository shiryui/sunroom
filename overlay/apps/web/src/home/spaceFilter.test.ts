import { expect, it } from "vite-plus/test";

import { parseHiddenSpaces } from "./spaceFilter";

it.each([
  { saved: { hiddenKeys: ["work", "garden"] }, hiddenKeys: ["work", "garden"] },
  { saved: { hiddenKeys: ["work", 5, null] }, hiddenKeys: ["work"] },
  { saved: { hiddenKeys: null }, hiddenKeys: [] },
  { saved: { hiddenKeys: 5 }, hiddenKeys: [] },
  { saved: { hiddenKeys: "work" }, hiddenKeys: [] },
  { saved: {}, hiddenKeys: [] },
  { saved: null, hiddenKeys: [] },
  { saved: undefined, hiddenKeys: [] },
])("reads the hidden spaces from $saved", ({ saved, hiddenKeys }) => {
  expect(parseHiddenSpaces(saved)).toEqual({ hiddenKeys });
});
