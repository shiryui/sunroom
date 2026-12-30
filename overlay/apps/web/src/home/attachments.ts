import {
  clipboardHtmlImageContent,
  clipboardImageNotReady,
  imagesToAttachBesidePastedText,
  shouldHandleComposerAttachmentPaste,
} from "../components/chat/composerAttachmentFiles";
import { splitTransferredFiles } from "../components/chat/workspaceFileDrop";
import type { DraftId } from "../composerDraftStore";
import { useSidebarPendingFileDropStore } from "../sidebarPendingFileDropStore";

export interface PastedAttachments {
  readonly files: ReadonlyArray<File>;
  readonly keepsText: boolean;
  readonly problem: "folder" | "notReady" | null;
}

export function readPastedAttachments(clipboard: DataTransfer): PastedAttachments {
  const { files, folders, unreadyImages } = splitTransferredFiles(clipboard);
  if (clipboardImageNotReady({ types: clipboard.types, files, folders, unreadyImages })) {
    return { files: [], keepsText: false, problem: "notReady" };
  }
  if (folders.length > 0) return { files, keepsText: false, problem: "folder" };
  const plainText = clipboard.getData("text/plain");
  const html = clipboardHtmlImageContent(clipboard.getData("text/html"));
  if (
    shouldHandleComposerAttachmentPaste({
      files,
      plainText,
      htmlIsOnlyImage: html === "only-image",
    })
  ) {
    return { files, keepsText: false, problem: null };
  }
  return {
    files: imagesToAttachBesidePastedText({
      files,
      plainText,
      htmlHasImageAndText: html === "image-and-text",
    }),
    keepsText: true,
    problem: null,
  };
}

export function attachToDraft(draftId: DraftId, files: ReadonlyArray<File>) {
  if (files.length === 0) return;
  useSidebarPendingFileDropStore
    .getState()
    .queuePendingFileDrop({ target: draftId, files: [...files] });
}
