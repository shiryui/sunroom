import {
  NodeId,
  ProviderSessionId,
  RuntimeRequestId,
  type ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

import { type FakeThread, threadWithHistory } from "./fakeEnvironment";

type RequestKind = "command" | "user_input";

export function waitingThread(input: {
  readonly name: string;
  readonly title: string;
  readonly kind: RequestKind;
  readonly askedAt: string;
  readonly request:
    | Pick<Extract<OrchestrationV2TurnItem, { type: "approval_request" }>, "type" | "prompt">
    | Pick<Extract<OrchestrationV2TurnItem, { type: "user_input_request" }>, "type" | "questions">;
  readonly delegatedBy?: ThreadId;
}): FakeThread {
  const thread = threadWithHistory(input.name, 1);
  const requestId = RuntimeRequestId.make(`${input.name}-request`);
  const createdAt = DateTime.makeUnsafe(input.askedAt);
  const base = {
    id: TurnItemId.make(`${input.name}-request-item`),
    threadId: thread.id,
    runId: thread.runs[0]!.id,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 10,
    title: null,
    startedAt: createdAt,
    updatedAt: createdAt,
    status: "waiting" as const,
    completedAt: null,
    requestId,
  };
  const item: OrchestrationV2TurnItem =
    input.request.type === "approval_request"
      ? { ...base, ...input.request, requestKind: "command" }
      : { ...base, ...input.request };
  return {
    ...thread,
    title: input.title,
    ...(input.delegatedBy ? { providerSubagentOf: input.delegatedBy } : {}),
    items: [...thread.items, item],
    runtimeRequests: [
      {
        id: requestId,
        nodeId: NodeId.make(`${input.name}-node`),
        providerTurnId: null,
        nativeRequestRef: null,
        kind: input.kind,
        status: "pending",
        responseCapability: {
          type: "live",
          providerSessionId: ProviderSessionId.make(`${input.name}-session`),
        },
        createdAt,
        resolvedAt: null,
      },
    ],
    shell: {
      status: "waiting",
      ...(input.delegatedBy ? { creationSource: "mcp" as const } : {}),
      pendingRuntimeRequest: { id: requestId, kind: input.kind, createdAt },
    },
  };
}

export const questionThread = waitingThread({
  name: "question",
  title: "Pick a chart colour",
  kind: "user_input",
  askedAt: "2026-03-17T19:20:00.000Z",
  request: {
    type: "user_input_request",
    questions: [
      {
        id: "colour",
        header: "Colour",
        question: "Which colour should the `sales` chart use?",
        options: [
          { label: "Blue", description: "Matches the other charts" },
          { label: "Green", description: "Stands out more" },
        ],
      },
    ],
  },
});
