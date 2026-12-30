import { expect, it } from "vite-plus/test";

import { findSpaceNamed } from "./spaces.logic";

const garden = { id: "garden", name: "Garden" };

it.each([
  { name: "gARDEN", found: garden },
  { name: "Gard", found: undefined },
  { name: null, found: undefined },
])("finds a space by its whole name in any case: $name", ({ name, found }) => {
  expect(findSpaceNamed([{ id: "work", name: "Work" }, garden], name)).toBe(found);
});
