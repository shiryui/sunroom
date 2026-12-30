import { createFileRoute } from "@tanstack/react-router";

import { SpacesPage } from "../home/SpacesPage";

export const Route = createFileRoute("/_chat/spaces/")({
  component: SpacesPage,
});
