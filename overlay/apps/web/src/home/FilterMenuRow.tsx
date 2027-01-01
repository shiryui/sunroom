import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../lib/utils";

export function FilterMenuRow({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-7 sm:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export function FilterSectionToggle({
  icon,
  summary,
  expanded,
  panelId,
  onToggle,
}: {
  icon: ReactNode;
  summary: ReactNode;
  expanded: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  const Chevron = expanded ? ChevronUpIcon : ChevronDownIcon;
  return (
    <FilterMenuRow aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
      {icon}
      <span dir="auto" className="min-w-0 flex-1 truncate">
        {summary}
      </span>
      <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </FilterMenuRow>
  );
}
