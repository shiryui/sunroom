import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import { T } from "gt-react";

export function RequestSummary({ thread }: { thread: EnvironmentThreadShell }) {
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") {
    return <T>asked a question</T>;
  }
  const request = resolveThreadRequest(thread);
  if (request === "action") return <T>needs you to do something</T>;
  if (request === "request") return <T>has a message to review</T>;
  return <T>needs your OK</T>;
}
