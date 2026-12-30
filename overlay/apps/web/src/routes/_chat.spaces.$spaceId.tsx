import { createFileRoute } from "@tanstack/react-router";

import { SpacePage } from "../home/SpacePage";

function SpaceRoute() {
  const { spaceId } = Route.useParams();
  return <SpacePage key={spaceId} spaceId={spaceId} />;
}

export const Route = createFileRoute("/_chat/spaces/$spaceId")({
  component: SpaceRoute,
});
