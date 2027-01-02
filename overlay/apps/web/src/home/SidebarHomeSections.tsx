import { scopedProjectKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { Link, useLocation } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { BookOpenIcon, ChevronDownIcon, HouseIcon, LayoutGridIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { ProjectFavicon, ThreadGroupIcon } from "../components/ProjectFavicon";
import { RelativeTimeLabel } from "../components/sidebar/SidebarThreadRow";
import { SidebarMenuButton, useSidebarMobile } from "../components/ui/sidebar";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useNowMinute } from "../hooks/useNowMinute";
import { cn } from "../lib/utils";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import { useDelegatedUnderParent, useProjects, useQuietThreadShells } from "../state/entities";
import { textDirection } from "../textDirection";
import { buildThreadRouteParams } from "../threadRoutes";
import { buildHomeSections, waitingSince } from "./home.logic";
import { projectKeyOf } from "./projectOptions";
import { ReorderableProjects } from "./ReorderableProjects";
import { RequestSummary } from "./RequestSummary";
import { spaceDropProps } from "./chatDrop";
import { useKeepSpaces } from "./useKeepSpaces";
import { useSpaces } from "./useSpaces";

const COLLAPSED_PROJECT_COUNT = 6;

function useCloseMobileSidebar() {
  const { isMobile, setOpenMobile } = useSidebarMobile();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

function SidebarPageLink({
  to,
  icon,
  children,
}: {
  to: "/" | "/skills" | "/spaces";
  icon: ReactNode;
  children: ReactNode;
}) {
  const isOpen = useLocation({ select: (location) => location.pathname === to });
  const closeMobileSidebar = useCloseMobileSidebar();
  return (
    <SidebarMenuButton
      isActive={isOpen}
      render={
        <Link to={to} aria-current={isOpen ? "page" : undefined} onClick={closeMobileSidebar} />
      }
    >
      {icon}
      <span>{children}</span>
    </SidebarMenuButton>
  );
}

export function SidebarPageLinks() {
  return (
    <nav className="mt-1 flex flex-col gap-0.5 border-b border-sidebar-border pb-2">
      <SidebarPageLink to="/" icon={<HouseIcon />}>
        <T context="the home screen">Home</T>
      </SidebarPageLink>
      <SidebarPageLink to="/skills" icon={<BookOpenIcon />}>
        <T>Skills</T>
      </SidebarPageLink>
    </nav>
  );
}

const sectionHeadingClassName =
  "flex h-8 cursor-pointer items-center gap-2 rounded-md text-left text-xs text-sidebar-muted-foreground outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70";

function SectionLabel({
  title,
  count,
  isUrgent = false,
}: {
  title: string;
  count: number;
  isUrgent?: boolean;
}) {
  return (
    <>
      <span className="flex-1">{title}</span>
      <span
        className={cn(
          "flex min-w-3 justify-center tabular-nums",
          isUrgent ? "font-medium text-warning-foreground" : "text-secondary-label",
        )}
      >
        {count}
      </span>
    </>
  );
}

function SectionArrow({ expanded }: { expanded: boolean }) {
  return (
    <ChevronDownIcon aria-hidden className={cn("size-3 shrink-0", !expanded && "-rotate-90")} />
  );
}

function CollapsibleSection({
  storageKey,
  title,
  count,
  isUrgent = false,
  children,
}: {
  storageKey: string;
  title: string;
  count: number;
  isUrgent?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useLocalStorage(storageKey, true, Schema.Boolean);
  return (
    <section aria-label={title} className={cn(expanded && "not-last:pb-2")}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className={cn(sectionHeadingClassName, "w-full ps-2 pe-2.5")}
      >
        <SectionArrow expanded={expanded} />
        <SectionLabel title={title} count={count} isUrgent={isUrgent} />
      </button>
      {expanded ? children : null}
    </section>
  );
}

function WaitingDot() {
  return <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />;
}

function SidebarSpaces() {
  const gt = useGT();
  const spaces = useSpaces().filter((space) => !space.isFinished);
  const pathname = useLocation({ select: (location) => location.pathname });
  const closeMobileSidebar = useCloseMobileSidebar();
  return (
    <CollapsibleSection
      storageKey="t3code:home:sidebar-spaces-expanded"
      title={gt({ context: "named groups of related chats" })`Spaces`}
      count={spaces.length}
    >
      <SidebarPageLink to="/spaces" icon={<LayoutGridIcon />}>
        <T context="named groups of related chats">All spaces</T>
      </SidebarPageLink>
      {spaces.length === 0 ? (
        <p className="px-2.5 py-1 text-sm text-sidebar-muted-foreground">
          <T context="named groups of related chats">No current spaces</T>
        </p>
      ) : null}
      <ul>
        {spaces.map(({ group, needsYou }) => {
          const isOpen = pathname === `/spaces/${group.id}`;
          return (
            <li key={group.id}>
              <SidebarMenuButton
                {...spaceDropProps(group.id)}
                className="data-thread-move-over:bg-sidebar-row-hover data-thread-move-over:ring-1 data-thread-move-over:ring-inset data-thread-move-over:ring-primary/70"
                isActive={isOpen}
                render={
                  <Link
                    to="/spaces/$spaceId"
                    params={{ spaceId: group.id }}
                    aria-current={isOpen ? "page" : undefined}
                    onClick={closeMobileSidebar}
                  />
                }
              >
                <ThreadGroupIcon icon={group.icon} className="size-4 shrink-0" />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-sidebar-foreground",
                    !isOpen && "font-normal",
                  )}
                  dir={textDirection(group.name)}
                >
                  {group.name}
                </span>
                {needsYou.length > 0 ? <WaitingDot /> : null}
              </SidebarMenuButton>
            </li>
          );
        })}
      </ul>
    </CollapsibleSection>
  );
}

export function SidebarHomeSections({
  projectGroups,
  onlyShownProjectKey,
  onShowOnlyProject,
}: {
  projectGroups: ReadonlyArray<SidebarProjectSnapshot> | null;
  onlyShownProjectKey: string | null;
  onShowOnlyProject: (projectKey: string | null) => void;
}) {
  const gt = useGT();
  useKeepSpaces();
  const threads = useQuietThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const now = `${useNowMinute()}:00.000Z`;
  const { needsYou } = buildHomeSections({ threads, delegatedUnderParent, now });
  const projectTitles = new Map(
    useProjects().map((project) => [projectKeyOf(project), project.title]),
  );
  const waitingProjects = new Set(needsYou.map(scopedProjectKey));
  const closeMobileSidebar = useCloseMobileSidebar();
  const [showsAllProjects, setShowsAllProjects] = useState(false);
  const listedProjects = (projectGroups ?? []).filter(
    (group, index) =>
      showsAllProjects ||
      index < COLLAPSED_PROJECT_COUNT ||
      group.projectKey === onlyShownProjectKey,
  );

  return (
    <div className="mb-2 flex flex-col border-b border-sidebar-border pb-3">
      <CollapsibleSection
        storageKey="t3code:home:sidebar-needs-me-expanded"
        title={gt`Needs me`}
        count={needsYou.length}
        isUrgent={needsYou.length > 0}
      >
        {needsYou.length > 0 ? (
          <ul>
            {needsYou.map((thread) => {
              const projectTitle = projectTitles.get(scopedProjectKey(thread));
              return (
                <li key={`${thread.environmentId}:${thread.id}`}>
                  <Link
                    to="/$environmentId/$threadId"
                    params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
                    onClick={closeMobileSidebar}
                    className="flex gap-2.5 rounded-lg px-2.5 py-1.5 outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="flex h-5 items-center">
                      <WaitingDot />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-sm text-sidebar-foreground"
                        dir={textDirection(thread.title)}
                      >
                        {thread.title}
                      </span>
                      <span className="flex min-w-0 gap-1 text-xs text-sidebar-muted-foreground">
                        {projectTitle ? (
                          <>
                            <bdi className="truncate">{projectTitle}</bdi>
                            <span aria-hidden>·</span>
                          </>
                        ) : null}
                        <span className="shrink-0">
                          <RequestSummary thread={thread} />
                        </span>
                        <span aria-hidden>·</span>
                        <span className="shrink-0 tabular-nums">
                          <RelativeTimeLabel timestamp={waitingSince(thread)} />
                        </span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-2.5 py-1 text-sm text-sidebar-muted-foreground">
            <T>All caught up</T>
          </p>
        )}
      </CollapsibleSection>
      <SidebarSpaces />
      {projectGroups !== null && projectGroups.length > 1 ? (
        <CollapsibleSection
          storageKey="t3code:home:sidebar-projects-expanded"
          title={gt`Projects`}
          count={projectGroups.length}
        >
          <ReorderableProjects projects={projectGroups} listedProjects={listedProjects}>
            {(group) => {
              const isSelected = group.projectKey === onlyShownProjectKey;
              const isWaiting = group.memberProjectRefs.some((ref) =>
                waitingProjects.has(scopedProjectKey(ref)),
              );
              return (
                <SidebarMenuButton
                  isActive={isSelected}
                  aria-pressed={isSelected}
                  aria-label={gt`Show only ${{ project: group.displayName }}`}
                  onClick={() => onShowOnlyProject(isSelected ? null : group.projectKey)}
                >
                  <ProjectFavicon
                    project={group}
                    fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
                    className="size-4 shrink-0"
                    defer
                  />
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-sidebar-foreground",
                      !isSelected && "font-normal",
                    )}
                    dir={textDirection(group.displayName)}
                  >
                    {group.displayName}
                  </span>
                  {isWaiting ? <WaitingDot /> : null}
                </SidebarMenuButton>
              );
            }}
          </ReorderableProjects>
          {projectGroups.length > COLLAPSED_PROJECT_COUNT ? (
            <SidebarMenuButton size="sm" onClick={() => setShowsAllProjects(!showsAllProjects)}>
              {showsAllProjects ? <T>Show fewer projects</T> : <T>Show every project</T>}
            </SidebarMenuButton>
          ) : null}
        </CollapsibleSection>
      ) : null}
    </div>
  );
}
