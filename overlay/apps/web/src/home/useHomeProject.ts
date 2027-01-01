import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";

import { pickHomeProject } from "../homeDraft";
import { useQuietThreadShells } from "../state/entities";
import { useConnectedEnvironmentIds, usePrimaryEnvironment } from "../state/environments";

export const useHomeProject = (projects: ReadonlyArray<EnvironmentProject>) =>
  pickHomeProject({
    projects,
    threads: useQuietThreadShells(),
    connectedEnvironmentIds: useConnectedEnvironmentIds(),
    primary: usePrimaryEnvironment(),
  });
