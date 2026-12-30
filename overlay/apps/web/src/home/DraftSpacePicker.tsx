import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, CircleSlashIcon, LayoutGridIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { ThreadGroupIcon } from "../components/ProjectFavicon";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu";
import { type DraftId, useComposerDraftStore } from "../composerDraftStore";
import { randomUUID } from "../lib/utils";
import { environmentThreadShells } from "../state/threads";
import { textDirection } from "../textDirection";
import { SpaceEmojiPicker } from "./SpaceEmojiPicker";
import { NO_SPACE } from "./spaceFilter";
import { findSpaceNamed } from "./spaces.logic";

function setDraftSpace(draftId: DraftId, group: ThreadGroup | null) {
  const store = useComposerDraftStore.getState();
  const session = store.getDraftSession(draftId);
  if (session === null || session.promotedTo != null) return;
  store.setLogicalProjectDraftThreadId(
    session.logicalProjectKey,
    scopeProjectRef(session.environmentId, session.projectId),
    draftId,
    { group },
  );
}

function MenuIcon({ children }: { children: ReactNode }) {
  return <span className="flex size-4 shrink-0 items-center justify-center">{children}</span>;
}

function SpaceOption({ value, children }: { value: string; children: ReactNode }) {
  return (
    <MenuRadioItem value={value} closeOnClick>
      <span className="flex items-center gap-2">
        {children}
        <span className="ms-auto flex size-3.5 shrink-0">
          <MenuRadioItemIndicator />
        </span>
      </span>
    </MenuRadioItem>
  );
}

function NewSpaceDialog({
  spaces,
  onChoose,
  onClose,
}: {
  spaces: ReadonlyArray<ThreadGroup>;
  onChoose: (space: ThreadGroup) => void;
  onClose: () => void;
}) {
  const gt = useGT();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<ThreadGroup["icon"]>();
  const spaceName = threadGroupName(name);
  const existing = findSpaceNamed(spaces, spaceName);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (spaceName === null) return;
            onChoose(existing ?? { id: randomUUID(), name: spaceName, ...(icon ? { icon } : {}) });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>New space</T>
            </DialogTitle>
            <DialogDescription>
              <T>The space is saved when you send this chat.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex items-center gap-2">
              <SpaceEmojiPicker
                icon={icon}
                onPick={setIcon}
                trigger={<Button size="icon" variant="outline" />}
                iconClassName="size-4"
              />
              <div className="min-w-0 flex-1">
                <Input
                  autoFocus
                  aria-label={gt`Name of the new space`}
                  placeholder={gt`Name a new space`}
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={spaceName === null}>
              {existing ? <T>Use this space</T> : <T>Create space</T>}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

export function DraftSpacePicker({ draftId }: { draftId: DraftId }) {
  const gt = useGT();
  const draftSpace = useComposerDraftStore(
    (store) => store.getDraftSession(draftId)?.group ?? null,
  );
  const listed = useAtomValue(environmentThreadShells.listedThreadGroupsAtom);
  const [naming, setNaming] = useState(false);
  const chosen = listed.find((space) => space.id === draftSpace?.id) ?? draftSpace;
  const spaces = chosen && !listed.includes(chosen) ? [...listed, chosen] : listed;

  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label={chosen ? gt`Space: ${{ name: chosen.name }}` : gt`Choose a space`}
          render={
            <Button
              size="sm"
              variant={chosen ? "ghost" : "ghost-muted"}
              className="pointer-events-auto min-w-0 max-w-full"
            />
          }
        >
          {chosen ? (
            <ThreadGroupIcon icon={chosen.icon} className="size-4 shrink-0" />
          ) : (
            <LayoutGridIcon aria-hidden className="size-4 shrink-0" />
          )}
          {chosen ? (
            <span className="min-w-0 truncate" dir={textDirection(chosen.name)}>
              {chosen.name}
            </span>
          ) : (
            <T>Choose a space</T>
          )}
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" />
        </MenuTrigger>
        <MenuPopup className="w-56">
          <MenuRadioGroup
            aria-label={gt`Space for this chat`}
            value={chosen?.id ?? NO_SPACE}
            onValueChange={(id: string) =>
              setDraftSpace(draftId, spaces.find((space) => space.id === id) ?? null)
            }
          >
            <SpaceOption value={NO_SPACE}>
              <MenuIcon>
                <CircleSlashIcon aria-hidden className="size-4 text-muted-foreground" />
              </MenuIcon>
              <T>No space</T>
            </SpaceOption>
            {spaces.map((space) => (
              <SpaceOption key={space.id} value={space.id}>
                <MenuIcon>
                  <ThreadGroupIcon icon={space.icon} className="size-4 shrink-0" />
                </MenuIcon>
                <span className="min-w-0 truncate" dir={textDirection(space.name)}>
                  {space.name}
                </span>
              </SpaceOption>
            ))}
          </MenuRadioGroup>
          <MenuSeparator />
          <MenuItem onClick={() => setNaming(true)}>
            <MenuIcon>
              <PlusIcon aria-hidden className="size-4 text-muted-foreground" />
            </MenuIcon>
            <T>New space…</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
      {naming ? (
        <NewSpaceDialog
          spaces={spaces}
          onChoose={(space) => {
            setDraftSpace(draftId, space);
            setNaming(false);
          }}
          onClose={() => setNaming(false)}
        />
      ) : null}
    </>
  );
}
