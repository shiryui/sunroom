import type { ReactNode } from "react";

import { useAllEnvironmentShellsBootstrapped, useProjects } from "../state/entities";
import { HomeScreen } from "./HomeScreen";

export function HomeOrFirstProject({ firstProject }: { firstProject: ReactNode }) {
  const hasProject = useProjects().some((project) => project.archivedAt == null);
  const bootstrapped = useAllEnvironmentShellsBootstrapped();
  return !hasProject && bootstrapped ? firstProject : <HomeScreen />;
}
