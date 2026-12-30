import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { T, useGT, Var } from "gt-react";
import { SquarePenIcon } from "lucide-react";

import { ProjectFavicon } from "../components/ProjectFavicon";
import { Button } from "../components/ui/button";
import { toastManager } from "../components/ui/toast";
import { pickHomeProject } from "../homeDraft";
import { useNewThreadHandler } from "../hooks/useHandleNewThread";
import { readNewThreadProjectRef } from "../lib/newThreadProject";
import { useProjects, useVisibleThreadShells } from "../state/entities";
import { useConnectedEnvironmentIds, usePrimaryEnvironment } from "../state/environments";
import { attachToDraft } from "./attachments";
import { clearMessage, MessageBox } from "./MessageBox";

const HOME_MESSAGE = "home";

function useStartChat() {
  const gt = useGT();
  const projects = useProjects();
  const threads = useVisibleThreadShells();
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironment();
  const startThread = useNewThreadHandler();
  const project = pickHomeProject({ projects, threads, connectedEnvironmentIds, primary });
  const start = async (prompt?: string, files: ReadonlyArray<File> = []) => {
    if (project === null) return;
    const projectRef = readNewThreadProjectRef(scopeProjectRef(project.environmentId, project.id));
    try {
      const opened = await startThread(projectRef, prompt === undefined ? undefined : { prompt });
      if (opened === null) return;
      attachToDraft(opened.draftId, files);
      if (prompt !== undefined) clearMessage(HOME_MESSAGE);
    } catch {
      toastManager.add({ type: "error", title: gt`Couldn’t start a new chat` });
    }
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
