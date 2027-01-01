import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { T, useGT, Var } from "gt-react";
import { SquarePenIcon } from "lucide-react";

import { ProjectFavicon } from "../components/ProjectFavicon";
import { Button } from "../components/ui/button";
import { readNewThreadProjectRef } from "../lib/newThreadProject";
import { useProjects } from "../state/entities";
import { clearMessage, MessageBox } from "./MessageBox";
import { useHomeProject } from "./useHomeProject";
import { useStartDraft } from "./useStartDraft";

const HOME_MESSAGE = "home";

function useStartChat() {
  const project = useHomeProject(useProjects());
  const startDraft = useStartDraft();
  const start = async (prompt?: string, files?: ReadonlyArray<File>) => {
    if (project === null) return;
    const projectRef = readNewThreadProjectRef(scopeProjectRef(project.environmentId, project.id));
    const opened = await startDraft(
      projectRef,
      prompt === undefined ? undefined : { prompt },
      files,
    );
    if (opened && prompt !== undefined) clearMessage(HOME_MESSAGE);
  };
  return { project, start };
}

export function NewChatButton() {
  const { project, start } = useStartChat();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={project === null}
      onClick={() => {
        void start();
      }}
    >
      <SquarePenIcon />
      <T>New chat</T>
    </Button>
  );
}

export function HomeComposer() {
  const gt = useGT();
  const { project, start } = useStartChat();
  return (
    <MessageBox
      messageKey={HOME_MESSAGE}
      placeholder={gt`Start something new…`}
      canStart={project !== null}
      onStart={(text, files) => {
        void start(text, files);
      }}
    >
      {project ? (
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <ProjectFavicon project={project} className="size-3.5 shrink-0" />
          <span className="truncate">
            <T>
              Opens a draft in <Var>{project.title}</Var>
            </T>
          </span>
        </span>
      ) : null}
    </MessageBox>
  );
}
