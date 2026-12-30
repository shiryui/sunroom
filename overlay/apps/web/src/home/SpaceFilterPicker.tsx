import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { part, plural, T, useGT } from "gt-react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { ThreadGroupIcon } from "../components/ProjectFavicon";
import { Checkbox } from "../components/ui/checkbox";
import { cn } from "../lib/utils";
import { textDirection } from "../textDirection";
import { NO_SPACE, type SpaceFilter } from "./spaceFilter";
import { useSpaces } from "./useSpaces";

function SpaceChoice({
  checked,
  indeterminate = false,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-base hover:bg-accent sm:min-h-7 sm:text-sm">
      <Checkbox checked={checked} indeterminate={indeterminate} onCheckedChange={onCheckedChange} />
      {children}
    </label>
  );
}

export function useSpaceFilterLabel(filter: SpaceFilter | null) {
  const gt = useGT();
  if (filter === null) return gt({ context: "named groups of related chats" })`All spaces`;
  const { shownSpaces, showsLoose } = filter;
  if (shownSpaces.length === 0) return showsLoose ? gt`Chats without a space` : gt`No spaces`;
  if (shownSpaces.length === 1 && !showsLoose) return shownSpaces[0]!.name;
  return gt`${plural(
    { count: shownSpaces.length },
    {
      one: part`${{ count: shownSpaces.length }} space`,
      other: part`${{ count: shownSpaces.length }} spaces`,
    },
  )}`;
}

const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

export function SpaceFilterPicker({
  filter,
  excludedEnvironmentIds,
  onHideSpaces,
}: {
  filter: SpaceFilter | null;
  excludedEnvironmentIds: ReadonlySet<EnvironmentId>;
  onHideSpaces: (hiddenKeys: Iterable<string>) => void;
}) {
  const gt = useGT();
  const panelId = useId();
  const [expanded, setExpanded] = useState(filter !== null);
  const summary = useSpaceFilterLabel(filter);
  const spaces = useSpaces()
    .filter(({ members }) =>
      members.some((thread) => !excludedEnvironmentIds.has(thread.environmentId)),
    )
    .toSorted((left, right) => Number(left.isFinished) - Number(right.isFinished));
  if (spaces.length === 0) return null;
  const hiddenKeys = filter?.hiddenKeys ?? NOTHING_HIDDEN;
  const keys = [...spaces.map(({ group }) => group.id), NO_SPACE];
  const shownCount = keys.filter((key) => !hiddenKeys.has(key)).length;
  const allShown = shownCount === keys.length;
  const toggle = (key: string, shown: boolean) => {
    const next = new Set(hiddenKeys);
    if (shown) next.delete(key);
    else next.add(key);
    onHideSpaces(next);
  };
  const Chevron = expanded ? ChevronUpIcon : ChevronDownIcon;

  return (
    <div
      className={cn(
        "flex flex-col border-t border-border/70 p-1",
        expanded ? "min-h-24" : "shrink-0",
      )}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded(!expanded)}
        className="flex min-h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-7 sm:text-sm"
      >
        <ThreadGroupIcon icon={undefined} className="size-4 shrink-0 text-muted-foreground" />
        <span dir="auto" className="min-w-0 flex-1 truncate">
          {summary}
        </span>
        <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {expanded ? (
        <div
          id={panelId}
          role="group"
          aria-label={gt`Filter by space`}
          className="max-h-56 min-h-0 overflow-y-auto"
        >
          <SpaceChoice
            checked={allShown}
            indeterminate={!allShown && shownCount > 0}
            onCheckedChange={(checked) =>
              onHideSpaces(checked ? [] : new Set([...hiddenKeys, ...keys]))
            }
          >
            <span>
              <T context="named groups of related chats">All spaces</T>
            </span>
          </SpaceChoice>
          {spaces.map(({ group }) => (
            <SpaceChoice
              key={group.id}
              checked={!hiddenKeys.has(group.id)}
              onCheckedChange={(checked) => toggle(group.id, checked)}
            >
              <ThreadGroupIcon icon={group.icon} className="size-4 shrink-0" />
              <span dir={textDirection(group.name)} className="min-w-0 flex-1 truncate">
                {group.name}
              </span>
            </SpaceChoice>
          ))}
          <SpaceChoice
            checked={!hiddenKeys.has(NO_SPACE)}
            onCheckedChange={(checked) => toggle(NO_SPACE, checked)}
          >
            <span className="text-muted-foreground">
              <T>Chats without a space</T>
            </span>
          </SpaceChoice>
        </div>
      ) : null}
    </div>
  );
}
