import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { Link, useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT, Var } from "gt-react";
import { type ReactNode, useState } from "react";

import { ThreadGroupIcon } from "../components/ProjectFavicon";
import { RelativeTimeLabel } from "../components/sidebar/SidebarThreadRow";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { pickHomeProject } from "../homeDraft";
import { useUpdateEnvironmentSettings } from "../hooks/useSettings";
import { randomUUID } from "../lib/utils";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { useServerConfigs, useVisibleThreadShells } from "../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironment,
} from "../state/environments";
import { textDirection } from "../textDirection";
import "./home.css";
import { PagePicker } from "./PagePicker";
import { SpaceEmojiPicker } from "./SpaceEmojiPicker";
import { spaceDropProps } from "./chatDrop";
import { resolveSpaceHome, useSavedSpaceHome } from "./spaceHome";
import { findSpaceNamed, type Space } from "./spaces.logic";
import { useCreateSpace } from "./useCreateSpace";
import { useSpaceProjects, useSpaces } from "./useSpaces";

function TurnOnSpaces({ environmentId, label }: { environmentId: EnvironmentId; label: string }) {
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <h2 className="text-base">
        <T>
          Spaces are off on <Var>{label}</Var>
        </T>
      </h2>
      <p className="text-sm text-muted-foreground">
        <T>
          This turns on T3 Code’s Thread groups for that machine, on every device. Forks and chats
          an agent starts will join the space of the chat they came from. If that chat has no space,
          T3 Code makes one named after it. You can turn this off in Settings, under Labs.
        </T>
      </p>
      <Button size="sm" onClick={() => updateSettings({ threadGroupsEnabled: true })}>
        <T>Turn on spaces</T>
      </Button>
    </section>
  );
}

function NewSpaceForm({
  projects,
  spaces,
}: {
  projects: ReadonlyArray<EnvironmentProject>;
  spaces: ReadonlyArray<Space>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const createSpace = useCreateSpace();
  const { environments } = useEnvironments();
  const threads = useVisibleThreadShells();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironment();
  const [savedHome, setSavedHome] = useSavedSpaceHome();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<ThreadGroup["icon"]>();
  const machines = environments.filter(({ environmentId }) =>
    projects.some((project) => project.environmentId === environmentId),
  );
  const { home, unavailable } = resolveSpaceHome(
    machines,
    savedHome,
    primary?.environmentId ?? null,
    import.meta.env.VITE_HOME_SPACES_ON,
  );
  const project = pickHomeProject({
    projects: projects.filter((candidate) => candidate.environmentId === home?.environmentId),
    threads,
    connectedEnvironmentIds,
    primary,
  });
  const spaceName = threadGroupName(name);
  const current = spaces.filter((space) => !space.isFinished).map(({ group }) => group);
  const existing = findSpaceNamed(current, spaceName);

  const openSpace = (spaceId: string) => navigate({ to: "/spaces/$spaceId", params: { spaceId } });
  const saveSpace = async (space: ThreadGroup) => {
    if (project === null) return;
    setSaving(true);
    const saved = await createSpace(project, space);
    setSaving(false);
    if (saved) await openSpace(space.id);
  };

  return (
    <form
      aria-label={gt`New space`}
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (spaceName === null || saving) return;
        if (existing) {
          void openSpace(existing.id);
          return;
        }
        void saveSpace({ id: randomUUID(), name: spaceName, ...(icon ? { icon } : {}) });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <SpaceEmojiPicker
          icon={icon}
          onPick={setIcon}
          trigger={<Button size="icon" variant="outline" />}
          iconClassName="size-4"
        />
        <div className="min-w-48 flex-1">
          <Input
            aria-label={gt`Name of the new space`}
            placeholder={gt`Name a new space`}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </div>
        {home && machines.length > 1 ? (
          <PagePicker
            label={gt`Save new spaces on`}
            value={home.environmentId}
            items={machines.map(({ environmentId, label }) => ({
              value: environmentId,
              label: gt`Save on ${{ machine: label }}`,
            }))}
            onChange={(environmentId) => {
              const machine = machines.find(
                (candidate) => candidate.environmentId === environmentId,
              );
              if (machine) setSavedHome({ environmentId, label: machine.label });
            }}
          />
        ) : null}
        <Button type="submit" disabled={spaceName === null || saving}>
          {existing ? <T>Open space</T> : <T>Create space</T>}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        <T>
          A space can start empty. It shows on every device that runs Sunroom and connects to the
          machine it is saved on.
        </T>
      </p>
      {unavailable !== null && home ? (
        <p role="status" className="text-sm text-warning-foreground">
          <T>
            <Var>{unavailable}</Var> is not available, so a new space will be saved on{" "}
            <Var>{home.label}</Var>.
          </T>
        </p>
      ) : null}
    </form>
  );
}

function SpaceCard({ space }: { space: Space }) {
  const gt = useGT();
  const { group, members, needsYou, running } = space;
  return (
    <li>
      <Link
        to="/spaces/$spaceId"
        params={{ spaceId: group.id }}
        {...spaceDropProps(group.id)}
        className="flex size-full flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-card-foreground outline-none hover:border-input hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-thread-move-over:ring-2 data-thread-move-over:ring-inset data-thread-move-over:ring-primary/70"
      >
        <span className="flex w-full items-center gap-2.5">
          <ThreadGroupIcon icon={group.icon} className="size-5 shrink-0" />
          <span
            className="min-w-0 flex-1 truncate text-base font-medium"
            dir={textDirection(group.name)}
          >
            {group.name}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            <RelativeTimeLabel timestamp={space.lastActivityAt} />
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>
            {gt`${plural(
              { count: members.length },
              {
                one: part`${{ count: members.length }} chat`,
                other: part`${{ count: members.length }} chats`,
              },
            )}`}
          </span>
          {running.length > 0 ? (
            <span>
              <T>
                <Var>{running.length}</Var> running
              </T>
            </span>
          ) : null}
          {needsYou.length > 0 ? (
            <span className="flex items-center gap-1.5 text-warning-foreground">
              <span aria-hidden className="size-2 rounded-full bg-warning" />
              <T>
                <Var>{needsYou.length}</Var> waiting on you
              </T>
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function SpaceCards({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-sm text-muted-foreground">{title}</h2>
      <ul className="grid gap-3 @2xl/spaces:grid-cols-2">{children}</ul>
    </section>
  );
}

export function SpacesPage() {
  const gt = useGT();
  const spaces = useSpaces();
  const projects = useSpaceProjects();
  const configs = useServerConfigs();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const { environments } = useEnvironments();
  const switchedOff = environments.filter(
    ({ environmentId }) =>
      connectedEnvironmentIds.includes(environmentId) &&
      configs.get(environmentId)?.settings.threadGroupsEnabled === false,
  );
  const current = spaces.filter((space) => !space.isFinished);
  const finished = spaces.filter((space) => space.isFinished);

  return (
    <SidebarInset
      {...workspaceAreaProps("spaces", 1, gt({ context: "named groups of related chats" })`Spaces`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div className="scrollbar-gutter-both @container/spaces min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-5 pt-6 pb-12 @4xl/spaces:px-8 @4xl/spaces:pt-12">
          <div className="flex flex-col gap-4">
            <h1 className="home-greeting text-5xl @4xl/spaces:text-6xl">
              <T context="named groups of related chats">Spaces</T>
            </h1>
            <p className="text-base text-muted-foreground">
              <T>Keep the chats for one goal together, whichever project they are in.</T>
            </p>
          </div>
          {projects.length > 0 ? (
            <NewSpaceForm projects={projects} spaces={spaces} />
          ) : switchedOff.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              <T>Connect to a machine with a project to create a space.</T>
            </p>
          ) : null}
          {current.length > 0 ? (
            <SpaceCards title={gt`Current`}>
              {current.map((space) => (
                <SpaceCard key={space.group.id} space={space} />
              ))}
            </SpaceCards>
          ) : null}
          {finished.length > 0 ? (
            <SpaceCards title={gt`Finished`}>
              {finished.map((space) => (
                <SpaceCard key={space.group.id} space={space} />
              ))}
            </SpaceCards>
          ) : null}
          {switchedOff.map(({ environmentId, label }) => (
            <TurnOnSpaces key={environmentId} environmentId={environmentId} label={label} />
          ))}
        </div>
      </div>
    </SidebarInset>
  );
}
