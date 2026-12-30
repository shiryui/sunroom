import type { ReactNode, Ref } from "react";

import { CollapsibleSectionHeader } from "../components/ui/collapsible-section-header";
import { ScrollArea } from "../components/ui/scroll-area";
import { attachSidebarTree } from "../lib/sidebarTree";
import { cn } from "../lib/utils";
import { type DockedShelf, shelfDockProps, shelfDropProps } from "./chatDrop";

interface DockedShelfProps {
  readonly label: string;
  readonly count: number;
  readonly isOpen: boolean;
  readonly isDropTarget?: boolean;
  readonly headingRef?: Ref<HTMLDivElement> | undefined;
  readonly onToggle: () => void;
}

function Shelf({
  shelf,
  label,
  count,
  isOpen,
  isDropTarget,
  headingRef,
  onToggle,
  children,
}: DockedShelfProps & { shelf: DockedShelf; children: ReactNode }) {
  const canOpen = count > 0;
  return (
    <div
      {...shelfDropProps(shelf)}
      data-testid={`sidebar-${shelf}-shelf`}
      className={cn(
        "flex flex-col rounded-md data-thread-move-over:bg-sidebar-row-hover data-thread-move-over:ring-1 data-thread-move-over:ring-inset data-thread-move-over:ring-primary/70",
        isOpen ? "min-h-0" : "shrink-0",
      )}
    >
      <div ref={headingRef} data-testid={`sidebar-${shelf}-bar`} className="mx-0.5 shrink-0">
        <CollapsibleSectionHeader
          data-sidebar-row={`shelf:${shelf}`}
          onClick={canOpen ? onToggle : undefined}
          expanded={canOpen ? isOpen : undefined}
          tone={isDropTarget ? "accent" : "muted"}
          accessory={<span className="font-normal tabular-nums">{count}</span>}
        >
          {label}
        </CollapsibleSectionHeader>
      </div>
      {isOpen ? (
        <ScrollArea
          hideScrollbars
          observeContent
          scrollFade
          scrollFadePadding={false}
          viewportTabIndex={-1}
          className="flex h-auto flex-col [&>[data-slot=scroll-area-viewport]]:h-auto [&>[data-slot=scroll-area-viewport]]:min-h-0 [&>[data-slot=scroll-area-viewport]]:[--fade-size:0.75rem]"
        >
          {children}
        </ScrollArea>
      ) : null}
    </div>
  );
}

export function ShelfDock({
  snoozed,
  settled,
  drawerRef,
  isSweeping,
}: {
  snoozed: DockedShelfProps;
  settled: DockedShelfProps;
  drawerRef: Ref<HTMLUListElement>;
  isSweeping: boolean;
}) {
  const drawer = (
    <ul
      ref={drawerRef}
      role="presentation"
      className={cn("relative flex flex-col gap-px", isSweeping && "**:pointer-events-none")}
    />
  );
  return (
    <div
      {...shelfDockProps}
      ref={attachSidebarTree}
      className="flex max-h-1/2 shrink-0 flex-col px-(--sidebar-content-inset) pb-(--sidebar-content-inset)"
    >
      <Shelf shelf="snoozed" {...snoozed}>
        {drawer}
      </Shelf>
      <Shelf shelf="settled" {...settled}>
        {drawer}
      </Shelf>
    </div>
  );
}
