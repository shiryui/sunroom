import { expect, it } from "vite-plus/test";

import { findSpaceNamed, spacesAtRisk } from "./spaces.logic";

const garden = { id: "garden", name: "Garden" };

it.each([
  { name: "gARDEN", found: garden },
  { name: "Gard", found: undefined },
  { name: null, found: undefined },
])("finds a space by its whole name in any case: $name", ({ name, found }) => {
  expect(findSpaceNamed([{ id: "work", name: "Work" }, garden], name)).toBe(found);
});

const anchorThat = (settledOverride: "settled" | null) =>
  ({ id: `anchor-${settledOverride}`, settledOverride }) as never;

it.each([
  { anchors: [], unsaved: 1, reopened: 0, when: "there is no hidden chat" },
  { anchors: [anchorThat(null)], unsaved: 0, reopened: 0, when: "the hidden chat is open" },
  { anchors: [anchorThat("settled")], unsaved: 0, reopened: 1, when: "it is settled" },
  {
    anchors: [anchorThat("settled"), anchorThat(null)],
    unsaved: 0,
    reopened: 0,
    when: "one of two is open",
  },
])("finds what a space needs to stay listed when $when", ({ anchors, unsaved, reopened }) => {
  const { withoutAnchor, settledAnchors } = spacesAtRisk([{ group: garden, anchors }]);
  expect(withoutAnchor).toHaveLength(unsaved);
  expect(settledAnchors).toHaveLength(reopened);
});
