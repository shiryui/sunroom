import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { useGT, useMessages } from "gt-react";
import { ImageIcon, XIcon } from "lucide-react";

import { classifyComposerAttachmentFile } from "../components/chat/composerAttachmentFiles";
import { ComposerImageThumbnail } from "../components/chat/ComposerImageThumbnail";
import { PierreEntryIcon } from "../components/chat/PierreEntryIcon";
import { Button } from "../components/ui/button";
import { useTheme } from "../hooks/useTheme";
import { useFormattingLocale } from "../i18n/I18nProvider";

export interface MessageAttachment {
  readonly id: string;
  readonly file: File;
}

const isImage = ({ file }: MessageAttachment) => classifyComposerAttachmentFile(file) === "image";

export function MessageAttachments({
  attachments,
  onRemove,
}: {
  attachments: ReadonlyArray<MessageAttachment>;
  onRemove: (id: string) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const locale = useFormattingLocale();
  const { resolvedTheme } = useTheme();
  const images = attachments.filter(isImage);
  const others = attachments.filter((attachment) => !isImage(attachment));
  return (
    <div
      data-message-attachments
      className="flex max-h-52 flex-col gap-2 overflow-y-auto px-2 pt-1 pb-2"
    >
      {images.length > 0 ? (
        <ul aria-label={gt`Attached images`} className="flex flex-wrap gap-2">
          {images.map(({ id, file }) => (
            <li
              key={id}
              className="relative size-16 overflow-hidden rounded-lg border border-border/80 bg-background"
            >
              <ComposerImageThumbnail
                file={file}
                alt={file.name}
                className="size-full object-cover"
                fallback={
                  <span className="flex size-full items-center justify-center text-secondary-label">
                    <ImageIcon aria-hidden className="size-4" />
                  </span>
                }
              />
              <Button
                variant="media-close"
                size="icon-xs"
                className="absolute top-1 right-1"
                aria-label={gt`Remove ${{ name: file.name }}`}
                onClick={() => onRemove(id)}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {others.length > 0 ? (
        <ul aria-label={gt`Attached files`} className="flex flex-col">
          {others.map(({ id, file }) => (
            <li key={id} className="flex min-w-0 items-center gap-2 text-sm">
              <PierreEntryIcon pathValue={file.name} kind="file" theme={resolvedTheme} />
              <span className="min-w-0 truncate" dir="auto">
                {file.name}
              </span>
              <span className="shrink-0 text-xs text-secondary-label">
                {formatAttachmentSize(file.size, messages, locale)}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={gt`Remove ${{ name: file.name }}`}
                onClick={() => onRemove(id)}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
