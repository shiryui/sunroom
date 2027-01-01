import { useAtomValue } from "@effect/atom-react";

import { useNowMinute } from "../hooks/useNowMinute";
import {
  useDelegatedUnderParent,
  useProjects,
  useServerConfigs,
  useQuietThreadShells,
} from "../state/entities";
import { useConnectedEnvironmentIds } from "../state/environments";
import { environmentThreadShells } from "../state/threads";
import { isOpenProject } from "./projectOptions";
import { buildSpaces } from "./spaces.logic";

export function useSpaces() {
  const threads = useQuietThreadShells();
  const anchors = useAtomValue(environmentThreadShells.spaceAnchorsAtom);
  const delegatedUnderParent = useDelegatedUnderParent();
  const now = `${useNowMinute()}:00.000Z`;
  return buildSpaces({ threads, anchors, delegatedUnderParent, now });
}

export function useSpaceProjects() {
  const projects = useProjects();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const configs = useServerConfigs();
  return projects.filter(
    (project) =>
      isOpenProject(project, connectedEnvironmentIds) &&
      configs.get(project.environmentId)?.settings.threadGroupsEnabled === true,
  );
}
