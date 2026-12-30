import { useAtomValue } from "@effect/atom-react";
import {
  type CatalogEmoji,
  loadEmojiCatalog,
  searchEmoji,
} from "@t3tools/client-runtime/emoji-catalog";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { msg, T, useGT, useMessages } from "gt-react";
import { SmilePlusIcon } from "lucide-react";
import { type ReactElement, useState } from "react";

import { ThreadGroupIcon } from "../components/ProjectFavicon";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { ScrollArea } from "../components/ui/scroll-area";
import { cn } from "../lib/utils";
import { firstEmoji } from "../projectIconOptions";

const emojiCatalogAtom = Atom.make(Effect.promise(loadEmojiCatalog)).pipe(
  Atom.withLabel("home:emoji-catalog"),
);

type SpaceIcon = ThreadGroup["icon"];

const EMOJI_GROUPS = [
  { group: 0, label: msg("Smileys") },
  { group: 1, label: msg("People") },
  { group: 3, label: msg("Animals and nature") },
  { group: 4, label: msg("Food and drink") },
  { group: 5, label: msg("Travel and places") },
  { group: 6, label: msg("Activities") },
  { group: 7, label: msg("Objects") },
  { group: 8, label: msg("Symbols") },
  { group: 9, label: msg("Flags") },
] as const;

function EmojiGrid({
  emojis,
  current,
  onPick,
}: {
  emojis: ReadonlyArray<CatalogEmoji>;
  current: string | null;
  onPick: (emoji: string) => void;
}) {
  return (
    <div className="grid grid-cols-7 gap-0.5">
      {emojis.map(({ emoji, label }) => (
        <button
          key={emoji}
          type="button"
          aria-label={label}
          aria-pressed={emoji === current}
          onClick={() => onPick(emoji)}
          className={cn(
            "flex size-9 cursor-pointer items-center justify-center rounded-md text-xl outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            emoji === current && "bg-accent ring-1 ring-inset ring-border",
          )}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

function EmojiPanel({ icon, onPick }: { icon: SpaceIcon; onPick: (icon: SpaceIcon) => void }) {
  const gt = useGT();
  const messages = useMessages();
  const [query, setQuery] = useState("");
  const catalog = useAtomValue(emojiCatalogAtom);
  const current = icon?.kind === "emoji" ? icon.emoji : null;
  const pickEmoji = (emoji: string) => onPick({ kind: "emoji", emoji });
  const emojis = AsyncResult.isSuccess(catalog) ? catalog.value : [];
  const isSearching = query.trim() !== "";
  const matches = searchEmoji(emojis, query);

  return (
    <div className="flex flex-col gap-3">
      <Input
        aria-label={gt`Search emojis`}
        placeholder={gt`Search emojis`}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          const text = event.currentTarget.value;
          const typed = firstEmoji(text);
          if (typed) pickEmoji(typed);
          else setQuery(text);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (matches[0]) pickEmoji(matches[0].emoji);
        }}
      />
      <div className="h-72">
        <ScrollArea scrollFade>
          <div className="flex flex-col gap-3 p-0.5">
            {AsyncResult.isInitial(catalog) ? (
              <p role="status" className="text-sm text-muted-foreground">
                <T>Loading emojis…</T>
              </p>
            ) : AsyncResult.isFailure(catalog) ? (
              <p role="alert" className="text-sm text-muted-foreground">
                <T>Couldn’t load the emojis. Close this and try again.</T>
              </p>
            ) : !isSearching ? (
              EMOJI_GROUPS.map(({ group, label }) => (
                <section key={group} aria-label={messages(label)}>
                  <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
                    {messages(label)}
                  </h3>
                  <EmojiGrid
                    emojis={emojis.filter((entry) => entry.group === group)}
                    current={current}
                    onPick={pickEmoji}
                  />
                </section>
              ))
            ) : matches.length > 0 ? (
              <EmojiGrid emojis={matches} current={current} onPick={pickEmoji} />
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                <T>No emojis match your search.</T>
              </p>
            )}
          </div>
        </ScrollArea>
      </div>
      {icon ? (
        <Button size="sm" variant="ghost" onClick={() => onPick(undefined)}>
          <T>Remove</T>
        </Button>
      ) : null}
    </div>
  );
}

export function SpaceEmojiPicker({
  icon,
  onPick,
  trigger,
  iconClassName,
}: {
  icon: SpaceIcon;
  onPick: (icon: SpaceIcon) => void;
  trigger: ReactElement;
  iconClassName: string;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={gt`Choose an emoji`} render={trigger}>
        {icon ? (
          <ThreadGroupIcon icon={icon} className={iconClassName} />
        ) : (
          <SmilePlusIcon className={cn(iconClassName, "text-muted-foreground")} />
        )}
      </PopoverTrigger>
      <PopoverPopup align="start" width="md">
        <EmojiPanel
          icon={icon}
          onPick={(next) => {
            setOpen(false);
            onPick(next);
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}
