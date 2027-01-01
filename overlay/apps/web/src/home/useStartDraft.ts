import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";

import { toastManager } from "../components/ui/toast";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { attachToDraft } from "./attachments";

export function useStartDraft() {
  const gt = useGT();
  const startThread = useNewThreadHandler();
  return async (
    projectRef: ScopedProjectRef,
    options?: Parameters<typeof startThread>[1],
    files: ReadonlyArray<File> = [],
  ) => {
    try {
      const opened = await startThread(projectRef, options);
      if (opened) attachToDraft(opened.draftId, files);
      return opened;
    } catch {
      toastManager.add({ type: "error", title: gt`Couldn’t start a new chat` });
      return null;
    }
  };
}
