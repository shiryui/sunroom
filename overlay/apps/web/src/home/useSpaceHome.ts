import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";

import { useEnvironments, usePrimaryEnvironment } from "../state/environments";
import { resolveSpaceHome, useSavedSpaceHome } from "./spaceHome";
import { useHomeProject } from "./useHomeProject";

export function useSpaceHome(projects: ReadonlyArray<EnvironmentProject>) {
  const { environments } = useEnvironments();
  const primary = usePrimaryEnvironment();
  const [savedHome, setSavedHome] = useSavedSpaceHome();
  const machines = environments.filter(({ environmentId }) =>
    projects.some((project) => project.environmentId === environmentId),
  );
  const { home, unavailable } = resolveSpaceHome(
    machines,
    savedHome,
    primary?.environmentId ?? null,
    import.meta.env.VITE_HOME_SPACES_ON,
  );
  const project = useHomeProject(
    projects.filter((candidate) => candidate.environmentId === home?.environmentId),
  );
  return { machines, home, unavailable, project, setSavedHome };
}
