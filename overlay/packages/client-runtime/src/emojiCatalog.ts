export interface CatalogEmoji {
  readonly emoji: string;
  readonly label: string;
  readonly group: number;
  readonly words: ReadonlyArray<string>;
}

const SKIN_TONE_AND_HAIR_GROUP = 2;
const NEWEST_EMOJI_VERSION_SYSTEM_FONTS_DRAW = 17;

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

let catalog: Promise<ReadonlyArray<CatalogEmoji>> | null = null;

export function loadEmojiCatalog(): Promise<ReadonlyArray<CatalogEmoji>> {
  catalog ??= import("emojibase-data/en/data.json").then((module) => {
    const entries = module.default.flatMap((entry) =>
      entry.group === undefined ||
      entry.group === SKIN_TONE_AND_HAIR_GROUP ||
      entry.version > NEWEST_EMOJI_VERSION_SYSTEM_FONTS_DRAW
        ? []
        : [{ ...entry, group: entry.group, order: entry.order ?? 0 }],
    );
    entries.sort((left, right) => left.group - right.group || left.order - right.order);
    return entries.map(({ emoji, label, group, tags }) => ({
      emoji,
      label,
      group,
      words: [...wordsOf(label), ...tags.flatMap(wordsOf)],
    }));
  });
  catalog.catch(() => {
    catalog = null;
  });
  return catalog;
}

export function searchEmoji(
  emojis: ReadonlyArray<CatalogEmoji>,
  query: string,
): ReadonlyArray<CatalogEmoji> {
  const terms = wordsOf(query);
  if (terms.length === 0) return [];
  const name = terms.join(" ");
  const rank = (label: string) => {
    const lowercase = label.toLowerCase();
    if (lowercase === name) return 0;
    if (lowercase.startsWith(name)) return 1;
    return lowercase.includes(name) ? 2 : 3;
  };
  const matches = emojis.filter(({ words }) =>
    terms.every((term) => words.some((word) => word.startsWith(term))),
  );
  return matches.sort((left, right) => rank(left.label) - rank(right.label));
}
