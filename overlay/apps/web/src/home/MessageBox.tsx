import { useGT } from "gt-react";
import { ArrowUpIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { create } from "zustand";

import {
  ComposerAttachButton,
  ComposerAttachInput,
} from "../components/chat/ComposerAttachmentStrip";
import { makeWorkspaceFileDropHandlers } from "../components/chat/workspaceFileDrop";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { useStableCallback } from "../hooks/useStableCallback";
import { cn, randomUUID } from "../lib/utils";
import { type MessageAttachment, MessageAttachments } from "./MessageAttachments";
import { readPastedAttachments } from "./attachments";

interface Message {
  readonly text: string;
  readonly attachments: ReadonlyArray<MessageAttachment>;
}

const EMPTY_MESSAGE: Message = { text: "", attachments: [] };

const useMessageStore = create<Readonly<Record<string, Message>>>(() => ({}));

function updateMessage(messageKey: string, change: (message: Message) => Partial<Message>) {
  useMessageStore.setState((messages) => {
    const message = messages[messageKey] ?? EMPTY_MESSAGE;
    return { [messageKey]: { ...message, ...change(message) } };
  });
}

export function clearMessage(messageKey: string) {
  useMessageStore.setState({ [messageKey]: EMPTY_MESSAGE });
}

export function MessageBox({
  messageKey,
  placeholder,
  canStart,
  onStart,
  children,
}: {
  messageKey: string;
  placeholder: string;
  canStart: boolean;
  onStart: (text: string, files: ReadonlyArray<File>) => void;
  children: ReactNode;
}) {
  const gt = useGT();
  const { text, attachments } = useMessageStore(
    (messages) => messages[messageKey] ?? EMPTY_MESSAGE,
  );
  const [isDropTarget, setIsDropTarget] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const canSubmit = canStart && (text.trim() !== "" || attachments.length > 0);
  const submit = () => {
    if (canSubmit)
      onStart(
        text,
        attachments.map(({ file }) => file),
      );
  };
  const attach = useStableCallback((files: ReadonlyArray<File>) => {
    if (files.length === 0) return;
    updateMessage(messageKey, (message) => ({
      attachments: [...message.attachments, ...files.map((file) => ({ id: randomUUID(), file }))],
    }));
    fieldRef.current?.focus();
  });
  const explain = (problem: "folder" | "notReady") =>
    toastManager.add({
      type: "error",
      title:
        problem === "folder"
          ? gt`Open the chat first to attach a folder.`
          : gt`The pasted image has not finished copying. Paste again in a moment.`,
    });
  return (
    <form
      aria-label={gt`Start a new chat`}
      className={cn(
        "pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-lg/8 focus-within:border-input [&_textarea]:resize-none",
        isDropTarget && "ring-2 ring-primary/70 ring-inset",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      {...makeWorkspaceFileDropHandlers({
        setDragActive: setIsDropTarget,
        addFiles: attach,
        addFolders: () => explain("folder"),
        onUnreadyImages: () => explain("notReady"),
      })}
    >
      {attachments.length > 0 ? (
        <MessageAttachments
          attachments={attachments}
          onRemove={(id) => {
            updateMessage(messageKey, (message) => ({
              attachments: message.attachments.filter((attachment) => attachment.id !== id),
            }));
            fieldRef.current?.focus();
          }}
        />
      ) : null}
      <Textarea
        ref={fieldRef}
        unstyled
        rows={1}
        aria-label={gt`Message for a new chat`}
        placeholder={placeholder}
        value={text}
        onChange={(event) => {
          const next = event.currentTarget.value;
          updateMessage(messageKey, () => ({ text: next }));
        }}
        onPaste={(event) => {
          const { files, keepsText, problem } = readPastedAttachments(event.clipboardData);
          if (!keepsText) event.preventDefault();
          if (problem) explain(problem);
          attach(files);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
      />
      <div className="flex items-center gap-1 pt-1 pl-1">
        <ComposerAttachInput ref={pickerRef} onPickFiles={attach} />
        <ComposerAttachButton onOpenPicker={() => pickerRef.current?.click()} />
        <div className="min-w-0 flex-1">{children}</div>
        <Button
          type="submit"
          size="icon-sm-pill"
          aria-label={gt`Open as a new chat`}
          disabled={!canSubmit}
        >
          <ArrowUpIcon />
        </Button>
      </div>
    </form>
  );
}
