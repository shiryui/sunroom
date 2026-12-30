import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { msg } from "gt-react";

import { requestCustomSnooze } from "../components/customSnoozeDialogStore";
import { pickSnoozePreset, resolveSnoozePresets } from "../components/Sidebar.snooze";
import type { MessageResolver } from "../i18n/messages";
import { readLocalApi } from "../localApi";

const CUSTOM = "custom";

export async function chooseSnooze(input: {
  point: { x: number; y: number };
  environmentId: EnvironmentId;
  timestampFormat: TimestampFormat;
  resolve: MessageResolver;
}) {
  const { point, environmentId, timestampFormat, resolve } = input;
  const presets = resolveSnoozePresets(new Date(), timestampFormat, environmentId, resolve);
  const picked = await readLocalApi()?.contextMenu.show(
    [
      ...presets.map(({ id, label, whenLabel }) => ({
        id: id as string,
        label,
        detail: whenLabel,
      })),
      { id: CUSTOM, label: resolve(msg("Custom…")), separatorBefore: presets.length > 0 },
    ],
    point,
  );
  if (!picked) return null;
  if (picked === CUSTOM) return requestCustomSnooze();
  return pickSnoozePreset(presets, picked, timestampFormat, environmentId, resolve) ?? null;
}
