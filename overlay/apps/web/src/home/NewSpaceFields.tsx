import { threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { cn, randomUUID } from "../lib/utils";
import { SpaceEmojiPicker } from "./SpaceEmojiPicker";
import { findSpaceNamed } from "./spaces.logic";

export function useNewSpace(spaces: ReadonlyArray<ThreadGroup>) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<ThreadGroup["icon"]>();
  const spaceName = threadGroupName(name);
  return {
    isNamed: spaceName !== null,
    existing: findSpaceNamed(spaces, spaceName),
    create: (): ThreadGroup | null =>
      spaceName === null ? null : { id: randomUUID(), name: spaceName, ...(icon ? { icon } : {}) },
    fields: { name, setName, icon, setIcon },
  };
}

export function NewSpaceFields({
  fields: { name, setName, icon, setIcon },
  className,
  autoFocus,
}: {
  fields: ReturnType<typeof useNewSpace>["fields"];
  className: string;
  autoFocus?: boolean;
}) {
  const gt = useGT();
  return (
    <>
      <SpaceEmojiPicker
        icon={icon}
        onPick={setIcon}
        trigger={<Button size="icon" variant="outline" />}
        iconClassName="size-4"
      />
      <div className={cn("flex-1", className)}>
        <Input
          autoFocus={autoFocus}
          aria-label={gt`Name of the new space`}
          placeholder={gt`Name a new space`}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </div>
    </>
  );
}
