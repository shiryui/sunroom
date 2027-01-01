import * as Schema from "effect/Schema";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useId, useRef } from "react";
import { flushSync } from "react-dom";

import { useLocalStorage } from "../hooks/useLocalStorage";
import { cn } from "../lib/utils";

const OPEN_PLUGINS_KEY = "t3code:home:skills-open-plugins";
const NO_PLUGINS: readonly string[] = [];
const PluginNames = Schema.Array(Schema.String);

const headingClassName = "flex w-full items-baseline gap-3 py-2.5 text-left";

export function PluginSection({
  plugin,
  count,
  isSearching,
  onFold,
  children,
}: {
  plugin: string;
  count: number;
  isSearching: boolean;
  onFold: () => void;
  children: ReactNode;
}) {
  const [openPlugins, setOpenPlugins] = useLocalStorage(OPEN_PLUGINS_KEY, NO_PLUGINS, PluginNames);
  const sectionRef = useRef<HTMLElement>(null);
  const contentId = useId();
  const isChosenOpen = openPlugins.includes(plugin);
  const isOpen = isSearching || isChosenOpen;

  const toggle = () => {
    if (!isChosenOpen) {
      setOpenPlugins((plugins) => [...plugins, plugin]);
      return;
    }
    flushSync(() => {
      setOpenPlugins((plugins) => plugins.filter((candidate) => candidate !== plugin));
      onFold();
    });
    sectionRef.current?.scrollIntoView({ block: "nearest" });
  };

  const label = (
    <>
      <span className="min-w-0 truncate text-base font-medium">{plugin}</span>
      <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
    </>
  );
  return (
    <section ref={sectionRef} aria-label={plugin} className="flex flex-col">
      <h3 className="sticky top-0 z-10 border-b border-border bg-background surface-grain">
        {isSearching ? (
          <span className={headingClassName}>{label}</span>
        ) : (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? contentId : undefined}
            onClick={toggle}
            className={cn(
              headingClassName,
              "cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            )}
          >
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-4 shrink-0 self-center text-muted-foreground",
                !isOpen && "-rotate-90 rtl:rotate-90",
              )}
            />
            {label}
          </button>
        )}
      </h3>
      {isOpen ? (
        <div id={contentId} className="pt-4 pb-2">
          {children}
        </div>
      ) : null}
    </section>
  );
}
