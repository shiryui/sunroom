import assert from "node:assert/strict";
import { test } from "node:test";

import { commentsIn, patchComments, without } from "./new-comments.mjs";

const slash = "//";
const patch = (...lines) =>
  ["diff --git a/x.ts b/x.ts", "--- a/x.ts", "+++ b/x.ts", "@@ -1,2 +1,2 @@", ...lines].join("\n");

test("finds whole-line, block, JSX and trailing comments", () => {
  const lines = [
    `${slash} why`,
    "/** why */",
    " * why",
    "{/* why */}",
    `const a = 1; ${slash} why`,
  ];
  assert.deepEqual(commentsIn(lines, "x.tsx"), lines);
  assert.deepEqual(commentsIn(["# why", "run # why"], "x.sh"), ["# why", "run # why"]);
});

test("ignores code, web addresses, regular expressions and strings", () => {
  const lines = [
    'const url = "https://example.com";',
    "expect(path).toMatch(/^\\/draft\\//);",
    `const text = "a ${slash} b";`,
    "const area = width * height;",
  ];
  assert.deepEqual(commentsIn(lines, "x.ts"), []);
});

test("allows tool directives and links", () => {
  const lines = [`${slash} oxlint-disable-next-line rule -- reason`, `${slash} see docs/adr/0001`];
  assert.deepEqual(commentsIn(lines, "x.ts"), []);
  assert.deepEqual(commentsIn(["#!/usr/bin/env bash"], "x.sh"), []);
});

test("reads comments a patch adds, not ones it keeps, moves or removes", () => {
  assert.deepEqual(patchComments(patch(`+${slash} new`, "+code();")), [`${slash} new`]);
  assert.deepEqual(patchComments(patch(` ${slash} kept`, `-${slash} gone`)), []);
  assert.deepEqual(patchComments(patch(`-${slash} moved`, `+  ${slash} moved`)), []);
});

test("counts repeated lines when comparing", () => {
  assert.deepEqual(without(["a", "a", "b"], ["a"]), ["a", "b"]);
});
