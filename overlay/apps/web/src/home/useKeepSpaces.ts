import { useAtomValue } from "@effect/atom-react";
import { useEffect, useEffectEvent, useRef } from "react";

import { liveShellEnvironmentIdsAtom } from "../state/shell";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { spacesAtRisk } from "./spaces.logic";
import { useSaveSpaceAnchor } from "./useCreateSpace";
import { useSpaceHome } from "./useSpaceHome";
import { useSpaceProjects, useSpaces } from "./useSpaces";

const KEEP_SPACE_AFTER_MS = 30_000;

// see docs/adr/0004
export function useKeepSpaces() {
  const { withoutAnchor, settledAnchors } = spacesAtRisk(useSpaces());
  const { home, unavailable, project } = useSpaceHome(useSpaceProjects());
  const liveEnvironmentIds = useAtomValue(liveShellEnvironmentIdsAtom);
  const saveAnchor = useSaveSpaceAnchor();
  const unsettle = useOrchestrationCommand(threadEnvironment.unsettle, { reportFailure: false });
  const triedSpaceIds = useRef(new Set<string>());

  const canSave =
    project !== null &&
    unavailable === null &&
    home !== undefined &&
    liveEnvironmentIds.has(home.environmentId);
  const unsaved = canSave ? withoutAnchor : [];
  const reopenable = settledAnchors.filter(({ environmentId }) =>
    liveEnvironmentIds.has(environmentId),
  );
  const atRisk = [...unsaved.map(({ id }) => id), ...reopenable.map(({ id }) => id)]
    .toSorted()
    .join("\n");

  const keepSpaces = useEffectEvent(() => {
    for (const { environmentId, id } of reopenable) {
      void unsettle({ environmentId, input: { threadId: id, reason: "user" } });
    }
    if (project === null) return;
    for (const group of unsaved) {
      if (triedSpaceIds.current.has(group.id)) continue;
      triedSpaceIds.current.add(group.id);
      void saveAnchor(project, group);
    }
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds a timer while a space is at risk, so the server gets its hidden chat after the wait
  useEffect(() => {
    if (atRisk === "") return;
    const timer = setTimeout(keepSpaces, KEEP_SPACE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [atRisk]);
}
