import { spaceAnchorId } from "@t3tools/client-runtime/state/space-anchor";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { DEFAULT_RUNTIME_MODE } from "@t3tools/contracts/providerPolicy";
import { useGT } from "gt-react";

import { toastManager } from "../components/ui/toast";
import { randomUUID } from "../lib/utils";
import { resolveProjectDefaultProviderModelSelection } from "../providerInstances";
import { useServerConfigs } from "../state/entities";
import { useEnvironmentProviders } from "../state/environments";
import { orchestrationEnvironment } from "../state/orchestration";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

export function useSaveSpaceAnchor() {
  const configs = useServerConfigs();
  const providersByEnvironment = useEnvironmentProviders();
  const dispatch = useOrchestrationCommand(orchestrationEnvironment.v2.dispatchCommand, {
    reportFailure: false,
  });
  const setAutoSettle = useOrchestrationCommand(threadEnvironment.setAutoSettle, {
    reportFailure: false,
  });
  const deleteThread = useOrchestrationCommand(threadEnvironment.delete, { reportFailure: false });

  return async (project: EnvironmentProject, group: ThreadGroup) => {
    const { environmentId } = project;
    const config = configs.get(environmentId);
    const providers = providersByEnvironment.get(environmentId);
    const modelSelection =
      project.defaultModelSelection ??
      (config && providers
        ? resolveProjectDefaultProviderModelSelection(providers, config.settings, project.id)
        : null);
    if (!modelSelection) return false;
    const threadId = spaceAnchorId(group.id);
    const created = await dispatch({
      environmentId,
      input: {
        type: "thread.create",
        commandId: CommandId.make(randomUUID()),
        createdBy: "user",
        creationSource: "web",
        threadId,
        projectId: project.id,
        title: group.name,
        titleRenamed: true,
        modelSelection,
        runtimeMode: DEFAULT_RUNTIME_MODE,
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        group,
      },
    });
    if (created._tag === "Failure") return false;
    const kept = await setAutoSettle({ environmentId, input: { threadId, enabled: false } });
    if (kept._tag === "Success") return true;
    await deleteThread({ environmentId, input: { threadId, onlyIfUnused: true } });
    return false;
  };
}

export function useCreateSpace() {
  const gt = useGT();
  const saveAnchor = useSaveSpaceAnchor();
  return async (project: EnvironmentProject, group: ThreadGroup) => {
    const saved = await saveAnchor(project, group);
    if (!saved) {
      toastManager.add({
        type: "error",
        title: gt`Couldn’t save the space`,
        description: gt`Check that the machine is connected and has an agent set up, then try again.`,
      });
    }
    return saved;
  };
}
