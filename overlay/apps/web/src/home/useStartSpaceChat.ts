import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";

import { toastManager } from "../components/ui/toast";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { attachToDraft } from "./attachments";

export function useStartSpaceChat() {
  const gt = useGT();
  const startThread = useNewThreadHandler();
  return async (
    project: EnvironmentProject,
    group: ThreadGroup,
    prompt?: string,
    files: ReadonlyArray<File> = [],
  ) => {
    try {
      const opened = await startThread(scopeProjectRef(project.environmentId, project.id), {
        group,
        ...(prompt === undefined ? {} : { prompt }),
      });
      if (opened === null) return false;
      attachToDraft(opened.draftId, files);
      return true;
    } catch {
      toastManager.add({ type: "error", title: gt`Couldn’t start a new chat` });
      return false;
    }
  };
}
