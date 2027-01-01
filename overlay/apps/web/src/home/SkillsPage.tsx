import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { resolveProviderSkillsForCwd } from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ServerProvider, ServerProviderSkill } from "@t3tools/contracts/server";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { part, plural, T, useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useProviderWorkspaceSnapshotRefresh } from "../components/chat/useProviderWorkspaceSnapshotRefresh";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SidebarInset } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { useComposerDraftStore } from "../composerDraftStore";
import { isElectron } from "../env";
import { cn } from "../lib/utils";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import {
  getDefaultProviderInstanceModel,
  isProviderInstancePickerReady,
  type ProviderInstanceEntry,
  providerInstanceEntriesFor,
  resolveProjectDefaultProviderModelSelection,
} from "../providerInstances";
import { searchProviderSkills } from "../providerSkillSearch";
import { useProjects, useServerConfigs } from "../state/entities";
import {
  useConnectedEnvironmentIds,
  useEnvironmentProviders,
  useEnvironments,
} from "../state/environments";
import "./home.css";
import { PagePicker } from "./PagePicker";
import { PluginSection } from "./PluginSection";
import { isOpenProject, projectKeyOf, projectOptions } from "./projectOptions";
import {
  closePanel,
  holdCard,
  isInSameRow,
  openPanel,
  readCardHeight,
  readCardTop,
  readPanelStart,
} from "./skillPanelMotion";
import { groupSkillsBySource, skillCardName } from "./skillSource";
import { summarizeSkill } from "./skillSummary";
import { useHomeProject } from "./useHomeProject";
import { useStartDraft } from "./useStartDraft";

function newChatInstanceId(
  settings: ServerSettings,
  providers: ReadonlyArray<ServerProvider>,
  project: EnvironmentProject,
) {
  return (
    resolveProjectSettings(settings, project.id, project).settings.defaultModelSelection
      ?.instanceId ??
    useComposerDraftStore.getState().stickyActiveProvider ??
    resolveProjectDefaultProviderModelSelection(providers, settings, project.id)?.instanceId
  );
}

function useStartSkillChat(project: EnvironmentProject, agent: ProviderInstanceEntry) {
  const startDraft = useStartDraft();
  return async (skill: ServerProviderSkill) => {
    const opened = await startDraft(scopeProjectRef(project.environmentId, project.id), {
      prompt: `$${skill.name} `,
    });
    if (opened === null) return;
    const { getComposerDraft, setModelSelection } = useComposerDraftStore.getState();
    const draft = getComposerDraft(opened.draftId);
    if (draft?.activeProvider === agent.instanceId) return;
    const model =
      draft?.modelSelectionByProvider[agent.instanceId]?.model ??
      getDefaultProviderInstanceModel([agent.snapshot], agent.instanceId);
    if (model) {
      setModelSelection(
        opened.draftId,
        { instanceId: agent.instanceId, model },
        { replaceOptions: true },
      );
    }
  };
}

type PanelPhase = "closed" | "open" | "closing";

function useSkillPanels() {
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [closingPaths, setClosingPaths] = useState<ReadonlyArray<string>>([]);
  const closedCardHeights = useRef(new Map<string, number>());
  const stopClosing = (path: string) =>
    setClosingPaths((paths) => paths.filter((candidate) => candidate !== path));

  const toggle = (item: HTMLElement, path: string) => {
    const heights = closedCardHeights.current;
    const top = readCardTop(item);
    const close = (closing: HTMLElement, closingPath: string) =>
      closePanel(closing, heights.get(closingPath) ?? 0, () => stopClosing(closingPath));

    if (openPath === path) {
      flushSync(() => {
        setOpenPath(null);
        setClosingPaths((paths) => [...paths, path]);
      });
      holdCard(item, top, [close(item, path)], null);
      return;
    }

    const shown = Array.from(
      item
        .closest("[data-skills-scroller]")
        ?.querySelectorAll<HTMLElement>("[data-skill-path]:has([data-skill-panel])") ?? [],
    );
    const inRow = shown.filter((candidate) => isInSameRow(candidate, item));
    const replaced =
      inRow.find((candidate) => candidate.dataset.skillPath === openPath) ?? inRow[0];
    const start = replaced ? readPanelStart(replaced) : null;
    const previous = shown.find(
      (candidate) => candidate.dataset.skillPath === openPath && !inRow.includes(candidate),
    );
    if (!shown.includes(item)) heights.set(path, readCardHeight(item));
    const replacedPaths = new Set(inRow.map((candidate) => candidate.dataset.skillPath));
    flushSync(() => {
      setOpenPath(path);
      setClosingPaths((paths) => [
        ...paths.filter((candidate) => !replacedPaths.has(candidate)),
        ...(previous && openPath ? [openPath] : []),
      ]);
    });
    const opened = openPanel(item, heights.get(path) ?? 0, start);
    const motions = [opened.motion];
    if (previous && openPath) motions.push(close(previous, openPath));
    holdCard(item, top, motions, opened);
  };

  const phaseOf = (path: string): PanelPhase =>
    openPath === path ? "open" : closingPaths.includes(path) ? "closing" : "closed";
  const forget = (skills: ReadonlyArray<ServerProviderSkill>) => {
    const paths = new Set(skills.map((skill) => skill.path));
    setOpenPath((path) => (path !== null && paths.has(path) ? null : path));
    setClosingPaths((closing) => closing.filter((path) => !paths.has(path)));
  };
  return { phaseOf, toggle, forget };
}

function SkillCard({
  skill,
  phase,
  onToggle,
  onStart,
}: {
  skill: ServerProviderSkill;
  phase: PanelPhase;
  onToggle: (item: HTMLElement) => void;
  onStart: () => void;
}) {
  const gt = useGT();
  const itemRef = useRef<HTMLLIElement>(null);
  const panelId = useId();
  const isOpen = phase === "open";
  const hasPanel = phase !== "closed";
  const name = skillCardName(skill);
  const summary = skill.shortDescription ?? skill.description;
  return (
    <li ref={itemRef} data-skill-path={skill.path} className="contents">
      <div data-skill-card className={cn("flex pb-3", hasPanel && "@max-2xl/skills:pb-0")}>
        <div className="relative min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? panelId : undefined}
            onClick={() => {
              if (itemRef.current) onToggle(itemRef.current);
            }}
            className={cn(
              "group flex size-full cursor-pointer flex-col gap-1.5 rounded-2xl border border-border bg-card p-4 text-left text-card-foreground outline-none hover:border-input hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              hasPanel &&
                "border-ring bg-muted hover:border-ring focus-visible:ring-1 @max-2xl/skills:rounded-b-none @max-2xl/skills:border-b-0",
            )}
          >
            <span className="flex w-full items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
                {name}
              </span>
              <ChevronDownIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-aria-expanded:rotate-180 motion-reduce:transition-none"
              />
            </span>
            {summary ? (
              <span
                className={cn(
                  "line-clamp-3 text-sm text-muted-foreground wrap-anywhere",
                  hasPanel && "@max-2xl/skills:hidden",
                )}
                dir="auto"
              >
                {summarizeSkill(summary)}
              </span>
            ) : null}
          </button>
          {hasPanel ? (
            <span
              data-skill-pointer
              aria-hidden
              className="absolute start-1/2 -bottom-4.5 z-1 hidden size-3 -translate-x-1/2 rotate-45 border-s border-t border-ring bg-muted @2xl/skills:block"
            />
          ) : null}
        </div>
      </div>
      {hasPanel ? (
        <section
          id={panelId}
          data-skill-panel
          aria-label={name}
          inert={!isOpen}
          className="col-span-full flex flex-col overflow-clip"
        >
          <div className="min-h-0 flex-auto overflow-clip rounded-b-2xl border border-t-0 border-ring bg-muted @2xl/skills:rounded-t-2xl @2xl/skills:border-t">
            <div
              data-skill-text
              className="flex flex-col items-start gap-4 px-4 pb-4 @2xl/skills:p-5"
            >
              <p
                className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground wrap-anywhere"
                dir="auto"
              >
                {skill.description ?? skill.shortDescription ?? gt`This skill has no description.`}
              </p>
              <Button onClick={onStart}>
                <T>Start chat</T>
              </Button>
            </div>
          </div>
          <div className="h-3 shrink-0" />
        </section>
      ) : null}
    </li>
  );
}

function SkillSection({
  title,
  count,
  hasStickyTitle = false,
  children,
}: {
  title: string;
  count: number;
  hasStickyTitle?: boolean;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section aria-label={title} className="mt-4 flex flex-col gap-4">
      <h2
        className={cn(
          "flex items-baseline gap-3 border-b border-border py-3",
          hasStickyTitle && "sticky top-0 z-10 bg-background surface-grain",
        )}
      >
        <span className="home-greeting min-w-0 truncate text-3xl">{title}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
      </h2>
      {children}
    </section>
  );
}

function SkillList({
  project,
  agent,
  query,
}: {
  project: EnvironmentProject;
  agent: ProviderInstanceEntry;
  query: string;
}) {
  const gt = useGT();
  const start = useStartSkillChat(project, agent);
  const panels = useSkillPanels();
  const { scanning } = useProviderWorkspaceSnapshotRefresh({
    environmentId: project.environmentId,
    gitCwd: project.workspaceRoot,
    instanceId: agent.instanceId,
  });
  const matches = searchProviderSkills(
    resolveProviderSkillsForCwd(agent.snapshot, project.workspaceRoot),
    query,
  );
  const isSearching = query.trim() !== "";
  const skills = !isSearching
    ? matches.toSorted((left, right) =>
        formatProviderSkillDisplayName(left).localeCompare(formatProviderSkillDisplayName(right)),
      )
    : matches;
  const { project: projectSkills, everywhere, plugins } = groupSkillsBySource(skills);
  const status = scanning
    ? gt`Looking for skills…`
    : skills.length > 0
      ? gt`${plural(
          { count: skills.length },
          {
            one: part`${{ count: skills.length }} skill. Pick it to read more.`,
            other: part`${{ count: skills.length }} skills. Pick one to read more.`,
          },
        )}`
      : !isSearching
        ? gt`${{ agent: agent.displayName }} has no skills here.`
        : gt`No skills match your search.`;

  const cards = (shown: ReadonlyArray<ServerProviderSkill>) => (
    <ul className="-mb-3 grid grid-flow-dense gap-x-3 @2xl/skills:grid-cols-2 @5xl/skills:grid-cols-3">
      {shown.map((skill) => (
        <SkillCard
          key={`${skill.name}:${skill.path}`}
          skill={skill}
          phase={panels.phaseOf(skill.path)}
          onToggle={(item) => panels.toggle(item, skill.path)}
          onStart={() => {
            void start(skill);
          }}
        />
      ))}
    </ul>
  );

  return (
    <>
      <p role="status" className="text-sm text-muted-foreground">
        {status}
      </p>
      <SkillSection
        title={gt`Only in ${{ project: project.title }}`}
        count={projectSkills.length}
        hasStickyTitle
      >
        {cards(projectSkills)}
      </SkillSection>
      <SkillSection title={gt`In every project`} count={everywhere.length} hasStickyTitle>
        {cards(everywhere)}
      </SkillSection>
      <SkillSection
        title={gt`From plugins`}
        count={plugins.reduce((total, [, grouped]) => total + grouped.length, 0)}
      >
        <div className="-mt-4 flex flex-col">
          {plugins.map(([plugin, grouped]) => (
            <PluginSection
              key={plugin}
              plugin={plugin}
              count={grouped.length}
              isSearching={isSearching}
              onFold={() => panels.forget(grouped)}
            >
              {cards(grouped)}
            </PluginSection>
          ))}
        </div>
      </SkillSection>
    </>
  );
}

function SkillsBrowser() {
  const gt = useGT();
  const projects = useProjects();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const { environments } = useEnvironments();
  const configs = useServerConfigs();
  const providersByEnvironment = useEnvironmentProviders();
  const [chosenProjectKey, setChosenProjectKey] = useState<string | null>(null);
  const [chosenAgentId, setChosenAgentId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const available = projects.filter((project) => isOpenProject(project, connectedEnvironmentIds));
  const homeProject = useHomeProject(available);
  const project =
    available.find((candidate) => projectKeyOf(candidate) === chosenProjectKey) ?? homeProject;
  const config = project ? configs.get(project.environmentId) : undefined;
  const providers = project ? providersByEnvironment.get(project.environmentId) : undefined;
  if (project === null || config === undefined || providers === undefined) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        <T>Connect to a machine with a project to see its skills.</T>
      </p>
    );
  }

  const agents = providerInstanceEntriesFor(providers, config.settings, project.id).filter(
    isProviderInstancePickerReady,
  );
  const defaultAgentId = newChatInstanceId(config.settings, providers, project);
  const agent =
    agents.find((candidate) => candidate.instanceId === chosenAgentId) ??
    agents.find((candidate) => candidate.instanceId === defaultAgentId) ??
    agents[0];
  const projectItems = projectOptions(available, environments).toSorted((left, right) =>
    left.label.localeCompare(right.label),
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-48 flex-1">
          <Input
            type="search"
            aria-label={gt`Search skills`}
            placeholder={gt`Search skills`}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </div>
        <PagePicker
          label={gt`Project`}
          value={projectKeyOf(project)}
          items={projectItems}
          onChange={setChosenProjectKey}
        />
        {agent && agents.length > 1 ? (
          <PagePicker
            label={gt`Agent`}
            value={agent.instanceId}
            items={agents.map((candidate) => ({
              value: candidate.instanceId,
              label: candidate.displayName,
            }))}
            onChange={setChosenAgentId}
          />
        ) : null}
      </div>
      {agent ? (
        <SkillList
          key={`${projectKeyOf(project)}:${agent.instanceId}`}
          project={project}
          agent={agent}
          query={query}
        />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          <T>No agent is ready on this machine.</T>
        </p>
      )}
    </>
  );
}

export function SkillsPage() {
  const gt = useGT();
  return (
    <SidebarInset
      {...workspaceAreaProps("skills", 1, gt`Skills`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <WorkspacePageHeader electron={isElectron} />
      <div
        data-skills-scroller
        className="scrollbar-gutter-both @container/skills min-h-0 scroll-pt-20 flex-1 overflow-y-auto"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 pt-6 pb-12 @4xl/skills:px-8 @4xl/skills:pt-12">
          <h1 className="home-greeting text-5xl @4xl/skills:text-6xl">
            <T>Skills</T>
          </h1>
          <SkillsBrowser />
        </div>
      </div>
    </SidebarInset>
  );
}
