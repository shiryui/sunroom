import { resolveProviderSkillSourceKind } from "@t3tools/client-runtime/providerSkills";
import type { ServerProviderSkill } from "@t3tools/contracts/server";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";

type Skills = ReadonlyArray<ServerProviderSkill>;

export interface SkillsBySource {
  readonly project: Skills;
  readonly everywhere: Skills;
  readonly plugins: ReadonlyArray<readonly [plugin: string, skills: Skills]>;
}

const pluginOf = ({ name }: Pick<ServerProviderSkill, "name">) => {
  const end = name.indexOf(":");
  return end > 0 ? name.slice(0, end) : null;
};

export function skillCardName(skill: Pick<ServerProviderSkill, "name" | "displayName">): string {
  const name = formatProviderSkillDisplayName(skill);
  const plugin = pluginOf(skill);
  return plugin !== null && name.startsWith(`${plugin}:`) ? name.slice(plugin.length + 1) : name;
}

export function groupSkillsBySource(skills: Skills): SkillsBySource {
  const own = { project: [] as ServerProviderSkill[], everywhere: [] as ServerProviderSkill[] };
  const byPlugin = new Map<string, ServerProviderSkill[]>();
  for (const skill of skills) {
    const plugin = pluginOf(skill);
    if (plugin === null) {
      const source = resolveProviderSkillSourceKind(skill);
      own[source === "project" || source === "repo" ? "project" : "everywhere"].push(skill);
      continue;
    }
    const known = byPlugin.get(plugin);
    if (known) known.push(skill);
    else byPlugin.set(plugin, [skill]);
  }
  return {
    ...own,
    plugins: [...byPlugin].toSorted(([left], [right]) => left.localeCompare(right)),
  };
}
