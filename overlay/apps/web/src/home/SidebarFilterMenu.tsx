import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { part, plural, T, useGT } from "gt-react";
import {
  FolderIcon,
  FolderPlusIcon,
  ListFilterIcon,
  RotateCcwIcon,
  SettingsIcon,
} from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useId,
  useReducer,
  useRef,
  useState,
} from "react";

import { FilterMenuRow, FilterSectionToggle } from "./FilterMenuRow";
import type { SpaceFilter } from "./spaceFilter";
import { SpaceFilterPicker, useSpaceFilterLabel } from "./SpaceFilterPicker";
import { useOrderWhileOpen } from "../hooks/useOrderWhileOpen";
import { useProjectPin } from "../hooks/useProjectGroupUpdate";
import { shortcutLabelForCommand } from "../keybindings";
import { cn } from "../lib/utils";
import type { SidebarProjectSnapshot } from "../sidebarProjectGrouping";
import { textDirection } from "../textDirection";
import { SidebarEnvironmentFilter } from "../components/sidebar/SidebarEnvironmentFilter";
import { ProjectRowActions } from "../components/ProjectComboboxRow";
import { ProjectEnvironmentBadge } from "../components/ProjectEnvironmentBadge";
import { ProjectFavicon } from "../components/ProjectFavicon";
import { isProjectPinShortcut, ProjectPinButton } from "../components/ProjectPinButton";
import { reduceSidebarProjectScopeMenuState } from "../components/Sidebar.logic";
import {
  useVirtualizedCombobox,
  VirtualizedComboboxList,
} from "../components/VirtualizedComboboxList";
import { Button } from "../components/ui/button";
import { CheckboxMark } from "../components/ui/checkbox";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../components/ui/combobox";
import { TooltipScrollDismissArea } from "../components/ui/tooltip";
import { SidebarHeaderIconButton } from "../components/sidebar/SidebarThreadHeader";

const ALL_PROJECTS_SCOPE_VALUE = "all";

const EMPTY_PROJECT_GROUP_MAP: ReadonlyMap<string, SidebarProjectSnapshot> = new Map();

const NO_KEYS: readonly string[] = [];

function identityKey(value: string) {
  return value;
}

export interface SidebarFilterMenuProps {
  readonly environments: readonly { environmentId: EnvironmentId; label: string }[];
  readonly excludedEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly onChangeEnvironmentFilter: (next: ReadonlySet<EnvironmentId>) => void;
  readonly scopeGroups: readonly SidebarProjectSnapshot[];
  readonly hiddenProjectKeys: ReadonlySet<string>;
  readonly showProjectEnvironments: boolean;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly environmentMachineById: ReadonlyMap<EnvironmentId, EnvironmentMachineKind>;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onToggleAllProjects: (shown: boolean) => void;
  readonly onToggleProject: (projectKey: string) => void;
  readonly spaceFilter: SpaceFilter | null;
  readonly onHideSpaces: (hiddenKeys: Iterable<string>) => void;
  readonly onOpenProjectSettings: (projectGroup: SidebarProjectSnapshot) => void;
  readonly onOpenAddProject: () => void;
}

/**
 * Isolated sidebar project scope dropdown. Keeps transient open/search state and virtualized
 * list work out of `Sidebar` so opening or filtering never re-renders thread rows.
 */
export function SidebarFilterMenu({
  environments,
  excludedEnvironmentIds,
  onChangeEnvironmentFilter,
  scopeGroups,
  hiddenProjectKeys,
  showProjectEnvironments,
  primaryEnvironmentId,
  environmentMachineById,
  keybindings,
  onToggleAllProjects,
  onToggleProject,
  spaceFilter,
  onHideSpaces,
  onOpenProjectSettings,
  onOpenAddProject,
}: SidebarFilterMenuProps) {
  const gt = useGT();
  const selected = environments.filter(
    (environment) => !excludedEnvironmentIds.has(environment.environmentId),
  );
  const filtered = selected.length < environments.length;
  const showEnvironmentFilter = environments.length > 1 || filtered;
  const environmentLabel = !filtered
    ? gt`All environments`
    : selected.length === 0
      ? gt`No environments`
      : selected.length === 1
        ? selected[0]!.label
        : gt`${plural(
            { count: selected.length },
            {
              one: part`${{ count: selected.length }} environments`,
              other: part`${{ count: selected.length }} environments`,
            },
          )}`;

  const shownProjects = scopeGroups.filter((group) => !hiddenProjectKeys.has(group.projectKey));
  const showsAllProjects = shownProjects.length === scopeGroups.length;
  const projectSummary = showsAllProjects
    ? gt`All projects`
    : shownProjects.length === 0
      ? gt`No projects`
      : shownProjects.length === 1
        ? shownProjects[0]!.displayName
        : gt`${plural(
            { count: shownProjects.length },
            {
              one: part`${{ count: shownProjects.length }} project`,
              other: part`${{ count: shownProjects.length }} projects`,
            },
          )}`;
  const projectLabel = showsAllProjects
    ? gt`Projects`
    : gt`Projects: ${{ projects: projectSummary }}`;
  const spaceLabel = useSpaceFilterLabel(spaceFilter);
  const scopeLabel = spaceFilter
    ? gt`${{ projects: projectLabel }} · ${{ spaces: spaceLabel }}`
    : projectLabel;
  const hasActiveFilter = filtered || spaceFilter !== null || !showsAllProjects;
  const filterSummaries = [
    { kind: "projects", text: gt`Projects: ${{ projects: projectSummary }}` },
    {
      kind: "spaces",
      text: gt({ context: "named groups of related chats" })`Spaces: ${{ spaces: spaceLabel }}`,
    },
    ...(showEnvironmentFilter
      ? [
          {
            kind: "environments",
            text: gt`Environments: ${{ environments: environmentLabel }}`,
          },
        ]
      : []),
  ];
  const [menuState, dispatchMenu] = useReducer(reduceSidebarProjectScopeMenuState, {
    open: false,
    query: "",
  });
  const [popupMounted, setPopupMounted] = useState(false);
  const hasPopupContent = menuState.open || popupMounted;
  const [projectsExpanded, setProjectsExpanded] = useState(false);
  const projectsPanelId = useId();
  const baseFilter = ComboboxPrimitive.useFilter();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();
  const combobox = useVirtualizedCombobox();
  // Safari may click after Ctrl+click opens settings; suppress that selection until the picker reopens.
  const suppressNextScopeChangeRef = useRef(false);

  const baseKeys: readonly string[] = [
    ALL_PROJECTS_SCOPE_VALUE,
    ...scopeGroups.map((project) => project.projectKey),
  ];
  const projectGroupByScopeKey: ReadonlyMap<string, SidebarProjectSnapshot> = hasPopupContent
    ? new Map(scopeGroups.map((project) => [project.projectKey, project] as const))
    : EMPTY_PROJECT_GROUP_MAP;

  // Pinning from a row keeps rows in place while the menu is open.
  const orderedKeys = useOrderWhileOpen(baseKeys, identityKey, hasPopupContent);

  const normalizedQuery = hasPopupContent ? menuState.query.trim().normalize("NFC") : "";
  const filteredKeys: readonly string[] = !projectsExpanded
    ? NO_KEYS
    : normalizedQuery.length === 0
      ? orderedKeys
      : orderedKeys.filter((key) => {
          const project = projectGroupByScopeKey.get(key);
          return (
            project !== undefined &&
            baseFilter.contains(project.displayName.normalize("NFC"), normalizedQuery)
          );
        });

  const labelForKey = (key: string) => {
    if (key === ALL_PROJECTS_SCOPE_VALUE) return gt`All projects`;
    return projectGroupByScopeKey.get(key)?.displayName ?? key;
  };

  const pinShortcutLabel = hasPopupContent
    ? shortcutLabelForCommand(keybindings, "thread.pin")
    : null;

  const handleProjectSettings = (
    event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
    projectGroup: SidebarProjectSnapshot,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    suppressNextScopeChangeRef.current = true;
    combobox.clearHighlight();
    dispatchMenu({ type: "project-settings-opened" });
    onOpenProjectSettings(projectGroup);
  };

  const toggleKey = (key: string) => {
    if (key === ALL_PROJECTS_SCOPE_VALUE) onToggleAllProjects(!showsAllProjects);
    else onToggleProject(key);
  };

  const listExtraData = {
    hiddenProjectKeys,
    showProjectEnvironments,
    primaryEnvironmentId,
    environmentMachineById,
    pinShortcutLabel,
    scopeGroups,
  };

  return (
    <Combobox
      items={orderedKeys}
      filteredItems={filteredKeys}
      autoHighlight
      virtualized
      itemToStringLabel={labelForKey}
      open={menuState.open}
      onOpenChange={(open, eventDetails) => {
        if (eventDetails.isCanceled) return;
        if (open) {
          suppressNextScopeChangeRef.current = false;
          setPopupMounted(true);
          setProjectsExpanded(!showsAllProjects);
        }
        if (!open) combobox.clearHighlight();
        dispatchMenu({ type: "open-changed", open });
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setPopupMounted(false);
      }}
      onItemHighlighted={(key, eventDetails) => {
        combobox.onItemHighlighted(menuState.open, key, eventDetails);
      }}
      value={null}
      onValueChange={(key: string | null, eventDetails) => {
        // Canceling skips Base UI's commit, which would freeze the search query, and its close.
        eventDetails.cancel();
        if (suppressNextScopeChangeRef.current) {
          suppressNextScopeChangeRef.current = false;
          return;
        }
        if (key) toggleKey(key);
      }}
    >
      <ComboboxTrigger
        render={
          <SidebarHeaderIconButton
            label={
              filtered
                ? gt`${{ projects: scopeLabel }} · ${{ environments: environmentLabel }}`
                : scopeLabel
            }
            tooltip={
              <span className="flex flex-col gap-0.5">
                {filterSummaries.map(({ kind, text }) => (
                  <span key={kind} dir="auto">
                    {text}
                  </span>
                ))}
              </span>
            }
            variant={hasActiveFilter ? "filtered" : "default"}
          />
        }
      >
        <ListFilterIcon className="size-4" />
      </ComboboxTrigger>
      {/* Refocusing the trigger after a pointer close shows its focus ring and opens its tooltip. */}
      <ComboboxPopup
        maxHeight="available"
        aria-label={gt`Projects`}
        align="start"
        collisionAvoidance={{ side: "flip", align: "shift" }}
        className="w-[min(18rem,var(--available-width))] overflow-hidden"
        finalFocus={(closeType) => closeType === "keyboard"}
        render={<TooltipScrollDismissArea holdPositionOnExit />}
      >
        <ComboboxSearchInput
          aria-label={gt`Search projects`}
          placeholder={gt`Search projects...`}
          value={menuState.query}
          onKeyDown={(event) => {
            if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            const scopeKey = combobox.getHighlightedKey();
            const project = scopeKey ? projectGroupByScopeKey.get(scopeKey) : null;
            // The thread pin shortcut pins the highlighted project here.
            if (
              project &&
              canPinProjectGroup(project) &&
              isProjectPinShortcut(event, keybindings)
            ) {
              event.preventDefault();
              event.stopPropagation();
              toggleProjectGroupPin(project);
              return;
            }
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
              return;
            }
            if (project) handleProjectSettings(event, project);
          }}
          onChange={(event) => {
            if (event.target.value) setProjectsExpanded(true);
            dispatchMenu({
              type: "query-changed",
              query: event.target.value,
            });
          }}
        />
        {hasActiveFilter ? (
          <div className="shrink-0 border-b border-border/70 p-1">
            <FilterMenuRow
              onClick={() => {
                dispatchMenu({ type: "open-changed", open: false });
                onToggleAllProjects(true);
                onHideSpaces([]);
                onChangeEnvironmentFilter(new Set());
              }}
              className="text-warning-foreground"
            >
              <RotateCcwIcon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 truncate">{gt`Reset filters`}</span>
            </FilterMenuRow>
          </div>
        ) : null}
        <div className="shrink-0 p-1">
          <FilterMenuRow
            onClick={() => {
              dispatchMenu({ type: "open-changed", open: false });
              onOpenAddProject();
            }}
          >
            <FolderPlusIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate">{gt`Add project`}</span>
          </FilterMenuRow>
        </div>
        <div className="shrink-0 border-t border-border/70 p-1">
          <FilterSectionToggle
            icon={<FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
            summary={projectSummary}
            expanded={projectsExpanded}
            panelId={projectsPanelId}
            onToggle={() => {
              setProjectsExpanded(!projectsExpanded);
              if (projectsExpanded) dispatchMenu({ type: "query-changed", query: "" });
            }}
          />
        </div>
        <div
          id={projectsPanelId}
          className={cn("flex flex-col", projectsExpanded ? "min-h-24" : "shrink-0")}
        >
          <ComboboxEmpty>{projectsExpanded ? <T>No matching projects.</T> : null}</ComboboxEmpty>
          <VirtualizedComboboxList
            items={filteredKeys}
            controller={combobox}
            extraData={listExtraData}
            searchQuery={menuState.query}
            aria-multiselectable
            aria-label={gt`Projects`}
            renderItem={(key, index) => {
              const label = labelForKey(key);
              const project = projectGroupByScopeKey.get(key) ?? null;
              const isShown = project ? !hiddenProjectKeys.has(key) : showsAllProjects;
              return (
                <ComboboxItem
                  key={key}
                  index={index}
                  aria-posinset={index + 1}
                  aria-setsize={filteredKeys.length}
                  hideIndicator
                  value={key}
                  aria-selected={isShown}
                  onContextMenu={(event) => {
                    if (project) handleProjectSettings(event, project);
                  }}
                >
                  <CheckboxMark
                    checked={isShown}
                    indeterminate={!project && !showsAllProjects && shownProjects.length > 0}
                  />
                  {project ? (
                    <ProjectFavicon
                      project={project}
                      fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                      className="size-4 shrink-0"
                      defer
                    />
                  ) : null}
                  <span
                    className="min-w-0 truncate"
                    dir={project ? textDirection(label) : undefined}
                  >
                    {label}
                  </span>
                  {project && showProjectEnvironments ? (
                    <ProjectEnvironmentBadge
                      group={project}
                      primaryEnvironmentId={primaryEnvironmentId}
                      machineByEnvironmentId={environmentMachineById}
                    />
                  ) : null}
                  {project ? (
                    <ProjectRowActions
                      pin={
                        canPinProjectGroup(project) ? (
                          <ProjectPinButton
                            name={project.displayName}
                            pinned={project.pinned}
                            shortcutLabel={pinShortcutLabel}
                            onToggle={() => toggleProjectGroupPin(project)}
                          />
                        ) : null
                      }
                      settings={
                        <Button
                          size="icon-xs"
                          variant="ghost-muted"
                          tabIndex={-1}
                          aria-hidden="true"
                          title={gt`Project settings for ${{ project: project.displayName }}`}
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            handleProjectSettings(event, project);
                          }}
                        >
                          <SettingsIcon className="size-3.5" />
                        </Button>
                      }
                    />
                  ) : (
                    // Keeps "All projects" as tall as the project rows.
                    <span className="ml-auto size-7 shrink-0 sm:size-6" />
                  )}
                </ComboboxItem>
              );
            }}
          />
        </div>
        <SpaceFilterPicker
          filter={spaceFilter}
          excludedEnvironmentIds={excludedEnvironmentIds}
          onHideSpaces={onHideSpaces}
        />
        {showEnvironmentFilter ? (
          <SidebarEnvironmentFilter
            label={environmentLabel}
            selectedCount={selected.length}
            environments={environments}
            excludedEnvironmentIds={excludedEnvironmentIds}
            machineByEnvironmentId={environmentMachineById}
            primaryEnvironmentId={primaryEnvironmentId}
            onChange={onChangeEnvironmentFilter}
          />
        ) : null}
      </ComboboxPopup>
    </Combobox>
  );
}
