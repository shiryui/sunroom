import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { msg, part, plural, T, useGT, useMessages } from "gt-react";

import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { useNowMinute } from "../hooks/useNowMinute";
import { cn } from "../lib/utils";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import {
  useAllEnvironmentShellsBootstrapped,
  useDelegatedUnderParent,
  useVisibleThreadShells,
} from "../state/entities";
import { usePrimaryEnvironment } from "../state/environments";
import { useEnvironmentShellHasSnapshot } from "../state/shell";
import { textDirection } from "../textDirection";
import "./home.css";
import { buildHomeSections, dayPart, needsYouCardId } from "./home.logic";
import { HomeComposer, NewChatButton } from "./HomeComposer";
import { NeedsYouCard } from "./NeedsYouCard";
import { ThreadRow, ThreadSection, useThreadOrigins } from "./ThreadList";
import { ProjectTile } from "./ThreadOrigin";

const GREETINGS = {
  morning: msg("Good morning"),
  afternoon: msg("Good afternoon"),
  evening: msg("Good evening"),
} as const;

function Greeting({ now }: { now: Date }) {
  const messages = useMessages();
  const name = import.meta.env.VITE_HOME_NAME;
  const greeting = messages(GREETINGS[dayPart(now)]);
  return (
    <h1 className="home-greeting text-5xl @4xl/home:text-6xl">
      {name ? (
        <>
          <span className="block">{greeting},</span>
          <span className="block text-muted-foreground">{name}</span>
        </>
      ) : (
        greeting
      )}
    </h1>
  );
}

function WaitingSummary({ count, loaded }: { count: number; loaded: boolean }) {
  const gt = useGT();
  if (count > 0) {
    return gt`${plural(
      { count },
      {
        one: part`${{ count }} chat is waiting on you.`,
        other: part`${{ count }} chats are waiting on you.`,
      },
    )}`;
  }
  return loaded ? <T>Nothing is waiting on you.</T> : <T>Loading your chats…</T>;
}

function showCard(thread: EnvironmentThreadShell) {
  const card = document.getElementById(needsYouCardId(thread));
  card?.scrollIntoView({ block: "start" });
  card?.focus({ preventScroll: true });
}

export function HomeScreen() {
  const gt = useGT();
  const threads = useVisibleThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const originOf = useThreadOrigins();
  const primary = usePrimaryEnvironment();
  const primaryLoaded = useEnvironmentShellHasSnapshot(primary?.environmentId ?? null);
  const allLoaded = useAllEnvironmentShellsBootstrapped();
  const now = `${useNowMinute()}:00.000Z`;
  const { needsYou, running, recent } = buildHomeSections({ threads, delegatedUnderParent, now });
  const hasWaiting = needsYou.length > 0;

  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt({ context: "the home screen" })`Home`)}
      role="main"
      className="group/page h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron}>
        <span className="flex-1" />
        <div className="[-webkit-app-region:no-drag]">
          <NewChatButton />
        </div>
      </WorkspacePageHeader>
      <div className="scrollbar-gutter-both @container/home min-h-0 flex-1 overflow-y-auto">
        <div
          className={cn(
            "mx-auto grid w-full max-w-xl gap-x-14 gap-y-8 px-5 pt-6 pb-44 group-has-data-[message-attachments]/page:pb-96 @4xl/home:px-8 @4xl/home:pt-12",
            hasWaiting &&
              "@4xl/home:max-w-6xl @4xl/home:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] @4xl/home:grid-rows-[auto_1fr]",
          )}
        >
          <div className="flex min-w-0 flex-col gap-6">
            <Greeting now={new Date(now)} />
            <p className="text-base text-muted-foreground">
              <WaitingSummary count={needsYou.length} loaded={primaryLoaded || allLoaded} />
            </p>
            {hasWaiting ? (
              <ul className="hidden flex-col gap-1 @4xl/home:flex">
                {needsYou.map((thread) => (
                  <li key={`${thread.environmentId}:${thread.id}`}>
                    <button
                      type="button"
                      onClick={() => showCard(thread)}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <ProjectTile project={originOf(thread).project} />
                      <span
                        className="min-w-0 flex-1 truncate text-sm"
                        dir={textDirection(thread.title)}
                      >
                        {thread.title}
                      </span>
                      <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          {hasWaiting ? (
            <section
              aria-label={gt`Needs you`}
              className="flex min-w-0 flex-col gap-5 @4xl/home:col-start-2 @4xl/home:row-span-2 @4xl/home:row-start-1"
            >
              {needsYou.map((thread) => (
                <NeedsYouCard
                  key={`${thread.environmentId}:${thread.id}`}
                  thread={thread}
                  {...originOf(thread)}
                />
              ))}
            </section>
          ) : null}
          <div className="flex min-w-0 flex-col gap-8">
            {running.length > 0 ? (
              <ThreadSection title={gt`Running now`}>
                {running.map((thread) => (
                  <ThreadRow
                    key={`${thread.environmentId}:${thread.id}`}
                    thread={thread}
                    timestamp={thread.latestRun?.requestedAt ?? thread.createdAt}
                    {...originOf(thread)}
                  />
                ))}
              </ThreadSection>
            ) : null}
            {recent.length > 0 ? (
              <ThreadSection title={gt`Recent`}>
                {recent.map((thread) => (
                  <ThreadRow
                    key={`${thread.environmentId}:${thread.id}`}
                    thread={thread}
                    timestamp={resolveThreadActivityTimestamp(thread)}
                    {...originOf(thread)}
                  />
                ))}
              </ThreadSection>
            ) : null}
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-background from-40% to-transparent px-4 pt-10 pb-5">
        <HomeComposer />
      </div>
    </SidebarInset>
  );
}
