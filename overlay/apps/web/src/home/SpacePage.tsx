import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import {
  openThreadGroupDialog,
  ungrouped,
  useSetThreadGroups,
} from "../components/ThreadGroupDialog";
import { Button } from "../components/ui/button";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { readThreadShells, useAllEnvironmentShellsBootstrapped } from "../state/entities";
import { useEnvironments, usePrimaryEnvironment } from "../state/environments";
import { useEnvironmentShellHasSnapshot } from "../state/shell";
import { textDirection } from "../textDirection";
import "./home.css";
import { clearMessage, MessageBox } from "./MessageBox";
import { NeedsYouCard } from "./NeedsYouCard";
import { PagePicker } from "./PagePicker";
import { projectKeyOf, projectOptions } from "./projectOptions";
import { SpaceEmojiPicker } from "./SpaceEmojiPicker";
import { spaceDropProps } from "./chatDrop";
import type { Space } from "./spaces.logic";
import { ThreadRow, ThreadSection, useThreadOrigins } from "./ThreadList";
import { useSpaceProjects, useSpaces } from "./useSpaces";
import { useStartSpaceChat } from "./useStartSpaceChat";

function SpaceComposer({ space }: { space: Space }) {
  const gt = useGT();
  const startChat = useStartSpaceChat();
  const available = useSpaceProjects();
  const { environments } = useEnvironments();
  const originOf = useThreadOrigins();
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const labels = projectOptions(available, environments);
  const anyProject = available.map(
    (project, index) => [projectKeyOf(project), { project, label: labels[index]!.label }] as const,
  );
  const usedProjects = [...space.members, ...space.anchors].flatMap((thread) => {
    const key = `${thread.environmentId}:${thread.projectId}`;
    const project = available.find(
      (candidate) =>
        candidate.id === thread.projectId && candidate.environmentId === thread.environmentId,
    );
    if (!project) return [];
    const { environmentLabel } = originOf(thread);
    const label = environmentLabel ? `${project.title} · ${environmentLabel}` : project.title;
    return [[key, { project, label }] as const];
  });
  const options = new Map(
    space.members.length === 0 ? [...usedProjects, ...anyProject] : usedProjects,
  );
  const [firstKey] = options.keys();
  const key = chosenKey !== null && options.has(chosenKey) ? chosenKey : firstKey;
  const target = key === undefined ? undefined : options.get(key);
  const messageKey = `space:${space.group.id}`;

  return (
    <MessageBox
      messageKey={messageKey}
      placeholder={gt`Start a chat in ${{ space: space.group.name }}…`}
      canStart={target !== undefined}
      onStart={(text, files) => {
        if (!target) return;
        void startChat(target.project, space.group, text, files).then((opened) => {
          if (opened) clearMessage(messageKey);
        });
      }}
    >
      {key !== undefined && options.size > 1 ? (
        <PagePicker
          label={gt`Project`}
          value={key}
          items={[...options].map(([value, { label }]) => ({ value, label }))}
          onChange={setChosenKey}
        />
      ) : (
        <p className="truncate text-xs text-muted-foreground">
          {target ? target.label : <T>This space’s machine is not connected.</T>}
        </p>
      )}
    </MessageBox>
  );
}

function SpaceContents({ space }: { space: Space }) {
  const gt = useGT();
  const originOf = useThreadOrigins();
  const navigate = useNavigate();
  const setThreadGroups = useSetThreadGroups();
  const { group, members, anchors, needsYou, running, open, setAside } = space;
  const deleteSpace = async () => {
    if (members.length > 0) {
      openThreadGroupDialog({ kind: "dissolve", group, threads: members });
      return;
    }
    const failed = await setThreadGroups(
      ungrouped(readThreadShells().filter((thread) => thread.group?.id === group.id)),
    );
    if (failed.length === 0) await navigate({ to: "/spaces" });
  };
  const sections = [
    { title: gt`Running now`, threads: running },
    { title: gt`Chats`, threads: open },
    { title: gt`Snoozed or settled`, threads: setAside },
  ];
  return (
    <div
      {...spaceDropProps(group.id)}
      className="group/page relative flex min-h-0 flex-1 flex-col data-thread-move-over:ring-2 data-thread-move-over:ring-inset data-thread-move-over:ring-primary/70"
    >
      <div className="scrollbar-gutter-both @container/space min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-5 pt-6 pb-44 group-has-data-[message-attachments]/page:pb-96 @4xl/space:px-8 @4xl/space:pt-12">
          <div className="flex items-center gap-4">
            <SpaceEmojiPicker
              icon={group.icon}
              onPick={(icon) => {
                const next = { id: group.id, name: group.name, ...(icon ? { icon } : {}) };
                void setThreadGroups(
                  readThreadShells()
                    .filter((thread) => thread.group?.id === group.id)
                    .map((thread) => ({ thread, group: next })),
                );
              }}
              trigger={<Button size="icon-xl" variant="ghost" />}
              iconClassName="size-9"
            />
            <h1
              className="home-greeting min-w-0 flex-1 pb-1 text-5xl wrap-anywhere"
              dir={textDirection(group.name)}
            >
              {group.name}
            </h1>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openThreadGroupDialog({ kind: "rename", group, threads: members })}
            >
              <PencilIcon />
              <T>Edit</T>
            </Button>
            {anchors.length > 0 ? (
              <Button size="sm" variant="outline" onClick={() => void deleteSpace()}>
                <Trash2Icon />
                <T>Delete space</T>
              </Button>
            ) : null}
          </div>
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <T>No chats yet. Start one below, or drag one here from the sidebar.</T>
            </p>
          ) : null}
          {needsYou.length > 0 ? (
            <section aria-label={gt`Waiting on you`} className="flex flex-col gap-4">
              <h2 className="text-sm text-muted-foreground">
                <T>Waiting on you</T>
              </h2>
              {needsYou.map((thread) => (
                <NeedsYouCard
                  key={`${thread.environmentId}:${thread.id}`}
                  thread={thread}
                  {...originOf(thread)}
                />
              ))}
            </section>
          ) : null}
          {sections.map(({ title, threads }) =>
            threads.length > 0 ? (
              <ThreadSection key={title} title={title}>
                {threads.map((thread) => (
                  <ThreadRow
                    key={`${thread.environmentId}:${thread.id}`}
                    thread={thread}
                    timestamp={resolveThreadActivityTimestamp(thread)}
                    {...originOf(thread)}
                  />
                ))}
              </ThreadSection>
            ) : null,
          )}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-background from-40% to-transparent px-4 pt-10 pb-5">
        <SpaceComposer space={space} />
      </div>
    </div>
  );
}

export function SpacePage({ spaceId }: { spaceId: string }) {
  const gt = useGT();
  const primary = usePrimaryEnvironment();
  const primaryLoaded = useEnvironmentShellHasSnapshot(primary?.environmentId ?? null);
  const allLoaded = useAllEnvironmentShellsBootstrapped();
  const space = useSpaces().find(({ group }) => group.id === spaceId);
  return (
    <SidebarInset
      {...workspaceAreaProps("space", 1, space?.group.name ?? gt`Space`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      {space ? (
        <SpaceContents space={space} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 text-center">
          <p role="status" className="text-sm text-muted-foreground">
            {primaryLoaded || allLoaded ? (
              <T>This space has no chats here. It may have been ungrouped or archived.</T>
            ) : (
              <T>Loading your chats…</T>
            )}
          </p>
          <Button size="sm" variant="outline" render={<Link to="/spaces" />}>
            <T>All spaces</T>
          </Button>
        </div>
      )}
    </SidebarInset>
  );
}
