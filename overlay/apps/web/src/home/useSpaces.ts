import { useNowMinute } from "../hooks/useNowMinute";
import {
  useDelegatedUnderParent,
  useProjects,
  useServerConfigs,
  useVisibleThreadShells,
} from "../state/entities";
import { useConnectedEnvironmentIds } from "../state/environments";
import { buildSpaces } from "./spaces.logic";

export function useSpaces() {
  const threads = useVisibleThreadShells();
  const delegatedUnderParent = useDelegatedUnderParent();
  const now = `${useNowMinute()}:00.000Z`;
  return buildSpaces({ threads, delegatedUnderParent, now });
}

export function useSpaceProjects() {
  const projects = useProjects();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const configs = useServerConfigs();
  return projects.filter(
    (project) =>
      project.archivedAt == null &&
      connectedEnvironmentIds.includes(project.environmentId) &&
      configs.get(project.environmentId)?.settings.threadGroupsEnabled === true,
  );
}
