import { expect, it } from "vite-plus/test";

import { loadEmojiCatalog, searchEmoji } from "./emojiCatalog.ts";

const found = async (query: string) =>
  searchEmoji(await loadEmojiCatalog(), query).map(({ emoji }) => emoji);

it("holds the full emoji set without bare skin tones or emoji no font draws yet", async () => {
  const emojis = (await loadEmojiCatalog()).map(({ emoji }) => emoji);
  expect(emojis.length).toBeGreaterThan(1800);
  expect(emojis).toContain("🇲🇾");
  expect(emojis).not.toContain("🏽");
  expect(emojis).toContain("\u{1FAEA}");
  expect(emojis).not.toContain("\u{1FAEB}");
});

it("ranks an exact name first and also matches keywords", async () => {
  expect((await found("house"))[0]).toBe("🏠");
  expect(await found("malay")).toContain("🇲🇾");
  expect(await found("quiet")).toContain("🤫");
  expect(await found("not an emoji")).toEqual([]);
});
