import { ThreadId } from "@t3tools/contracts/baseSchemas";

const SPACE_ANCHOR_PREFIX = "sunroom-space-";

export const spaceAnchorId = (spaceId: string) => ThreadId.make(`${SPACE_ANCHOR_PREFIX}${spaceId}`);

export const isSpaceAnchorId = (threadId: string) => threadId.startsWith(SPACE_ANCHOR_PREFIX);
