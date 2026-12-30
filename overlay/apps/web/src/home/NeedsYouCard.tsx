import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ChildApproval } from "../components/chat/ChildThreadApprovals";
import { RelativeTimeLabel } from "../components/sidebar/SidebarThreadRow";
import { Button } from "../components/ui/button";
import { useEnvironment } from "../state/environments";
import { childThreadApprovalsAtom, environmentThreadDetails } from "../state/threads";
import { textDirection } from "../textDirection";
import { buildThreadRouteParams } from "../threadRoutes";
import { needsYouCardId, waitingSince } from "./home.logic";
import { QuestionForm } from "./QuestionForm";
import { RequestSummary } from "./RequestSummary";
import { ProjectTile } from "./ThreadOrigin";

function useOpenThread() {
  const navigate = useNavigate();
  return (threadId: ThreadId, environmentId: EnvironmentId) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function OwnRequests({
  thread,
  project,
}: {
  thread: EnvironmentThreadShell;
  project: EnvironmentProject | null;
}) {
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const pending = useAtomValue(environmentThreadDetails.pendingRequestsAtom(threadRef));
  const openThread = useOpenThread();
  if (pending === null) {
    return (
      <Notice>
        <T>Loading the request…</T>
      </Notice>
    );
  }
  if (pending.approvals.length === 0 && pending.userInputs.length === 0) {
    return (
      <Notice>
        <T>Open the chat to respond.</T>
      </Notice>
    );
  }
  return (
    <>
      {pending.approvals.map((approval) => (
        <ChildApproval
          key={approval.requestId}
          entry={{ thread: threadRef, title: thread.title, approval }}
          layout="card"
          showSource={false}
          onOpenThread={(threadId, environmentId) =>
            openThread(threadId, environmentId ?? thread.environmentId)
          }
        />
      ))}
      {pending.userInputs.map((request) => (
        <QuestionForm
          key={request.requestId}
          threadRef={threadRef}
          request={request}
          cwd={thread.worktreePath ?? project?.workspaceRoot}
        />
      ))}
    </>
  );
}

function SubagentApprovals({ thread }: { thread: EnvironmentThreadShell }) {
  const approvals = useAtomValue(
    childThreadApprovalsAtom(scopeThreadRef(thread.environmentId, thread.id)),
  );
  const openThread = useOpenThread();
  if (approvals.length === 0) {
    return (
      <Notice>
        <T>A subagent needs your approval. Open the chat to respond.</T>
      </Notice>
    );
  }
  return approvals.map((entry) => (
    <ChildApproval
      key={`${entry.thread.threadId}:${entry.approval.requestId}`}
      entry={entry}
      layout="card"
      onOpenThread={(threadId, environmentId) =>
        openThread(threadId, environmentId ?? thread.environmentId)
      }
    />
  ));
}

function RequestBody({
  thread,
  project,
}: {
  thread: EnvironmentThreadShell;
  project: EnvironmentProject | null;
}) {
  const environment = useEnvironment(thread.environmentId);
  if (environment !== null && environment.connection.phase !== "connected") {
    return (
      <Notice>
        <T>
          <Var>{environment.label}</Var> is not connected. You can answer once it is back.
        </T>
      </Notice>
    );
  }
  const request = resolveThreadRequest(thread);
  if (request === "action") {
    return (
      <Notice>
        <T>The agent is waiting for you to do something. Open the chat for the details.</T>
      </Notice>
    );
  }
  if (request === "request") {
    return (
      <Notice>
        <T>A guest sent a message for you to review. Open the chat to see it.</T>
      </Notice>
    );
  }
  const hasOwnRequest = thread.hasPendingApprovals || thread.hasPendingUserInput;
  return (
    <>
      {hasOwnRequest ? <OwnRequests thread={thread} project={project} /> : null}
      {thread.pendingSubagentRequest === "approval" ? <SubagentApprovals thread={thread} /> : null}
      {thread.pendingSubagentRequest === "user_input" ? (
        <Notice>
          <T>A subagent has a question for you. Open the chat to answer it.</T>
        </Notice>
      ) : null}
    </>
  );
}

export function NeedsYouCard({
  thread,
  project,
  environmentLabel,
}: {
  thread: EnvironmentThreadShell;
  project: EnvironmentProject | null;
  environmentLabel: string | null;
}) {
  const gt = useGT();
  const params = buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id));
  const origin = [project?.title, environmentLabel].filter(Boolean).join(" · ");
  return (
    <article
      id={needsYouCardId(thread)}
      tabIndex={-1}
      aria-label={thread.title}
      className="scroll-my-6 overflow-hidden rounded-2xl border border-border bg-card text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <header className="flex items-center gap-3 bg-muted py-2.5 pr-2.5 pl-4">
        <ProjectTile project={project} />
        <h3 className="min-w-0 flex-1 text-base wrap-anywhere" dir={textDirection(thread.title)}>
          {thread.title}
        </h3>
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
          <RelativeTimeLabel timestamp={waitingSince(thread)} />
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={gt`Open chat: ${{ title: thread.title }}`}
          render={<Link to="/$environmentId/$threadId" params={params} />}
        >
          <T>Open chat</T>
        </Button>
      </header>
      <div className="flex flex-col gap-3 p-4">
        <p className="flex min-w-0 items-center gap-1.5 text-sm">
          {origin ? (
            <>
              <bdi className="truncate">{origin}</bdi>
              <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            </>
          ) : null}
          <span className="shrink-0 text-muted-foreground">
            <RequestSummary thread={thread} />
          </span>
        </p>
        <RequestBody thread={thread} project={project} />
      </div>
    </article>
  );
}
