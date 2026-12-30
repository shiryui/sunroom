import { createFileRoute } from "@tanstack/react-router";

import { SkillsPage } from "../home/SkillsPage";

export const Route = createFileRoute("/_chat/skills")({
  component: SkillsPage,
});
