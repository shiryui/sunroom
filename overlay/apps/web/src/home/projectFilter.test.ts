import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { buildSidebarProjectSnapshots } from "../sidebarProjectGrouping";
import type { Project } from "../types";
import { resolveProjectFilter, withProjectShown, withProjectToggled } from "./projectFilter";

const primaryEnvironmentId = EnvironmentId.make("env-primary");
const defaultGroupingSettings = {
  sidebarProjectGroupingMode: "repository" as const,
  sidebarProjectGroupingOverrides: {},
};

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: ProjectId.make("project-1"),
    environmentId: primaryEnvironmentId,
    title: "shared-repo",
    workspaceRoot: "/tmp/shared-repo",
    repositoryIdentity: null,
    defaultModelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-5-codex",
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    scripts: [],
    ...overrides,
  };
}

it("hides only the unticked project, and ignores hidden projects that are gone", () => {
  const named = (name: string, overrides: Partial<Project> = {}) =>
    makeProject({
      id: ProjectId.make(name),
      title: name,
      workspaceRoot: `/tmp/${name}`,
      ...overrides,
    });
  const groupsOf = (projects: Project[]) =>
    buildSidebarProjectSnapshots({
      projects,
      settings: defaultGroupingSettings,
      primaryEnvironmentId,
      resolveEnvironmentLabel: () => null,
    });
  const old = named("old", { archivedAt: "2026-01-02T00:00:00.000Z" });
  const groups = groupsOf([named("web"), named("api"), old]);
  const keyOf = (name: string) => groups.find((group) => group.displayName === name)!.projectKey;
  const shown = (input: Parameters<typeof resolveProjectFilter>[0]) =>
    resolveProjectFilter(input).scopedProjectKeys;

  expect(shown({ groups, hiddenKeys: [] })).toBeNull();
  expect(shown({ groups, hiddenKeys: ["gone", keyOf("old")] })).toBeNull();
  expect(shown({ groups, hiddenKeys: [keyOf("web")] })).toEqual(
    new Set(["env-primary:api", "env-primary:old"]),
  );
  const everything = groups.map((group) => group.projectKey);
  expect(shown({ groups, hiddenKeys: everything })).toEqual(new Set());
  expect(
    shown({
      groups: groupsOf([named("web"), named("api"), old, named("added")]),
      hiddenKeys: everything,
    }),
  ).toEqual(new Set(["env-primary:added"]));
  expect(withProjectShown({ groups, hiddenKeys: ["gone", keyOf("web")] }, keyOf("web"))).toEqual([
    "gone",
  ]);
});

it("keeps an archived project's chats after every project is ticked again", () => {
  const groups = buildSidebarProjectSnapshots({
    projects: ["web", "api", "old"].map((name) =>
      makeProject({
        id: ProjectId.make(name),
        title: name,
        workspaceRoot: `/tmp/${name}`,
        ...(name === "old" ? { archivedAt: "2026-01-02T00:00:00.000Z" } : {}),
      }),
    ),
    settings: defaultGroupingSettings,
    primaryEnvironmentId,
    resolveEnvironmentLabel: () => null,
  });
  const keyOf = (name: string) => groups.find((group) => group.displayName === name)!.projectKey;
  const everyProjectHidden = ["elsewhere", ...groups.map((group) => group.projectKey)];
  const reticked = ["web", "api"].reduce(
    (hiddenKeys, name) => withProjectToggled({ groups, hiddenKeys }, keyOf(name)),
    everyProjectHidden,
  );
  expect(reticked).toEqual(["elsewhere"]);
  const hiddenKeys = withProjectToggled({ groups, hiddenKeys: reticked }, keyOf("web"));
  expect(resolveProjectFilter({ groups, hiddenKeys }).scopedProjectKeys).toEqual(
    new Set(["env-primary:api", "env-primary:old"]),
  );
});
