import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../hooks/useLocalStorage";

interface Machine {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

const SavedMachine = Schema.NullOr(
  Schema.Struct({ environmentId: Schema.String, label: Schema.String }),
);

export function resolveSpaceHome<M extends Machine>(
  machines: ReadonlyArray<M>,
  saved: { readonly environmentId: string; readonly label: string } | null,
  primaryId: EnvironmentId | null,
  defaultLabel?: string,
) {
  const wanted = saved?.label ?? (defaultLabel?.trim() || null);
  const chosen = machines.find(({ environmentId, label }) =>
    saved ? environmentId === saved.environmentId : label.toLowerCase() === wanted?.toLowerCase(),
  );
  return {
    home:
      chosen ?? machines.find(({ environmentId }) => environmentId === primaryId) ?? machines[0],
    unavailable: chosen === undefined ? wanted : null,
  };
}

export const useSavedSpaceHome = () =>
  useLocalStorage("t3code:home:new-space-machine", null, SavedMachine);
