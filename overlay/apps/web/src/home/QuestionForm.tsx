import {
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  seedUserInputDraftAnswers,
  userInputDraftKey,
  type ThreadPendingUserInput,
  type ThreadUserInputQuestion,
} from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { T, useGT } from "gt-react";
import { CheckIcon, PencilIcon } from "lucide-react";
import { useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { useComposerDraftStore, type ComposerThreadDraftState } from "../composerDraftStore";
import { questionAttachmentDraftId, usePendingUserInputAnswers } from "../questionAttachments";
import { useEnvironmentScope } from "../state/session";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";

const NO_DRAFTS: Record<string, PendingUserInputDraftAnswer> = {};

function holdsChatOnlyContent(draft: ComposerThreadDraftState | undefined): boolean {
  return (
    draft !== undefined &&
    (draft.images.length > 0 || draft.files.length > 0 || draft.threadContexts.length > 0)
  );
}

function QuestionField({
  question,
  draft,
  disabled,
  threadRef,
  cwd,
  onChange,
}: {
  question: ThreadUserInputQuestion;
  draft: PendingUserInputDraftAnswer | undefined;
  disabled: boolean;
  threadRef: ScopedThreadRef;
  cwd: string | undefined;
  onChange: (draft: PendingUserInputDraftAnswer) => void;
}) {
  const gt = useGT();
  const customAnswer = draft?.customAnswer ?? "";
  const [typing, setTyping] = useState(false);
  const allowsCustomAnswer = question.allowCustomAnswer !== false;
  const showsCustomAnswer =
    allowsCustomAnswer && (typing || customAnswer !== "" || question.options.length === 0);
  const describedOptions = question.options.filter(
    (option) => option.description && option.description !== option.label,
  );
  return (
    <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
      <legend className="sr-only">{question.header}</legend>
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-background px-4 py-3">
        <p aria-hidden className="text-xs font-medium text-muted-foreground" dir="auto">
          {question.header}
        </p>
        <ChatMarkdown text={question.question} cwd={cwd} threadRef={threadRef} lineBreaks />
        {describedOptions.length > 0 ? (
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {describedOptions.map((option) => (
              <li key={option.value ?? option.label} className="wrap-anywhere" dir="auto">
                <span className="font-medium text-foreground">{option.label}</span>
                {": "}
                {option.description}
              </li>
            ))}
          </ul>
        ) : null}
        {question.options.some((option) => option.preview !== undefined) ? (
          <p className="text-xs text-muted-foreground">
            <T>These options have previews. Open the chat to see them.</T>
          </p>
        ) : null}
      </div>
      {question.options.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {question.options.map((option) => {
            const value = option.value ?? option.label;
            const selected = isPendingUserInputOptionSelected(question, draft, value);
            return (
              <Button
                key={value}
                size="sm-multiline"
                variant={selected ? "default" : "outline"}
                aria-pressed={selected}
                onClick={() => {
                  setTyping(false);
                  onChange(togglePendingUserInputOptionSelection(question, draft, value));
                }}
              >
                {selected && question.multiSelect ? <CheckIcon /> : null}
                <span dir="auto">{option.label}</span>
              </Button>
            );
          })}
          {allowsCustomAnswer ? (
            <Button
              size="sm-multiline"
              variant="outline"
              aria-expanded={showsCustomAnswer}
              onClick={() => setTyping(true)}
            >
              <PencilIcon />
              <T>Other…</T>
            </Button>
          ) : null}
        </div>
      ) : null}
      {showsCustomAnswer ? (
        <Textarea
          rows={1}
          autoFocus={typing}
          disabled={disabled}
          aria-label={gt`Your own answer to: ${{ question: question.header }}`}
          placeholder={gt`Your answer`}
          value={customAnswer}
          onChange={(event) =>
            onChange(setPendingUserInputCustomAnswer(question, draft, event.currentTarget.value))
          }
        />
      ) : null}
    </fieldset>
  );
}

export function QuestionForm({
  threadRef,
  request,
  cwd,
}: {
  threadRef: ScopedThreadRef;
  request: ThreadPendingUserInput;
  cwd: string | undefined;
}) {
  const gt = useGT();
  const { environmentId, threadId } = threadRef;
  const draftKey = userInputDraftKey(environmentId, threadId, request.requestId);
  const storedDrafts = usePendingUserInputAnswers((state) => state[draftKey] ?? NO_DRAFTS);
  const drafts: Record<string, PendingUserInputDraftAnswer> = seedUserInputDraftAnswers(
    request.questions,
    storedDrafts,
  );
  const hasChatOnlyContent = useComposerDraftStore((state) =>
    request.questions.some((question) =>
      holdsChatOnlyContent(
        state.draftsByThreadKey[
          questionAttachmentDraftId(environmentId, threadId, request.requestId, question.id)
        ],
      ),
    ),
  );
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const [phase, setPhase] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState<string | null>(null);

  const isAnswerable = request.responseCapability !== "not_resumable";
  const disabled = !canOperate || !isAnswerable || hasChatOnlyContent || phase !== "editing";
  const answers = buildPendingUserInputAnswers(request.questions, drafts);

  const send = async () => {
    if (disabled || answers === null) return;
    setPhase("sending");
    setError(null);
    const result = await respond({
      environmentId,
      input: { threadId, requestId: request.requestId, answers },
    });
    if (result._tag === "Success") {
      setPhase("sent");
      return;
    }
    setPhase("editing");
    if (isAtomCommandInterrupted(result)) return;
    const failure = squashAtomCommandFailure(result);
    setError(failure instanceof Error ? failure.message : gt`Your answer could not be sent.`);
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {request.questions.map((question) => (
        <QuestionField
          key={question.id}
          question={question}
          draft={drafts[question.id]}
          disabled={disabled}
          threadRef={threadRef}
          cwd={cwd}
          onChange={(draft) =>
            usePendingUserInputAnswers.setState((existing) => ({
              ...existing,
              [draftKey]: { ...existing[draftKey], [question.id]: draft },
            }))
          }
        />
      ))}
      {!isAnswerable ? (
        <p className="text-xs text-warning-foreground">
          <T>The agent that asked this has stopped. Open the chat to continue.</T>
        </p>
      ) : null}
      {hasChatOnlyContent ? (
        <p className="text-xs text-muted-foreground">
          <T>You attached something to this answer in the chat. Open the chat to send it.</T>
        </p>
      ) : null}
      {error !== null ? (
        <p role="alert" className="text-xs text-destructive-foreground">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="sm" disabled={disabled || answers === null}>
          {phase === "editing" ? (
            <T>Send answer</T>
          ) : phase === "sending" ? (
            <T>Sending</T>
          ) : (
            <T>Sent</T>
          )}
        </Button>
      </div>
    </form>
  );
}
