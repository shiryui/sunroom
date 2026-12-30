import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { canSnooze, effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

export type DockedShelf = "snoozed" | "settled";

export type ChatDrop = {
  readonly row: HTMLElement;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
} & ({ readonly kind: "space"; readonly group: ThreadGroup } | { readonly kind: DockedShelf });

const SPACE_DROP_ATTRIBUTE = "data-space-drop";
const SHELF_DROP_ATTRIBUTE = "data-shelf-drop";
const SHELF_DOCK_ATTRIBUTE = "data-shelf-dock";

export const spaceDropProps = (spaceId: string) => ({ [SPACE_DROP_ATTRIBUTE]: spaceId });
export const shelfDropProps = (shelf: DockedShelf) => ({ [SHELF_DROP_ATTRIBUTE]: shelf });

export const shelfDockProps = { [SHELF_DOCK_ATTRIBUTE]: "" };

export const isOverShelfDock = (point: { x: number; y: number }) =>
  document.elementFromPoint(point.x, point.y)?.closest(`[${SHELF_DOCK_ATTRIBUTE}]`) != null;

export const isDockedShelf = (section: string | undefined): section is DockedShelf =>
  section === "snoozed" || section === "settled";

export function findChatDrop(point: { x: number; y: number }) {
  const element = document
    .elementFromPoint(point.x, point.y)
    ?.closest<HTMLElement>(`[${SPACE_DROP_ATTRIBUTE}], [${SHELF_DROP_ATTRIBUTE}]`);
  if (!element) return null;
  const spaceId = element.getAttribute(SPACE_DROP_ATTRIBUTE);
  if (spaceId !== null) return { element, kind: "space" as const, spaceId };
  const isSnoozed = element.getAttribute(SHELF_DROP_ATTRIBUTE) === "snoozed";
  return { element, kind: isSnoozed ? ("snoozed" as const) : ("settled" as const) };
}

export function threadsMovableTo(
  shelf: DockedShelf,
  threads: ReadonlyArray<EnvironmentThreadShell>,
) {
  if (shelf === "settled") return threads.filter((thread) => thread.settledOverride !== "settled");
  const now = new Date().toISOString();
  return threads.filter(
    (thread) => canSnooze(thread, { now }) && !effectiveSnoozed(thread, { now }),
  );
}
