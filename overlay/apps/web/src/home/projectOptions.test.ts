import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { projectOptions } from "./projectOptions";

const laptop = { environmentId: EnvironmentId.make("laptop"), label: "Laptop" };
const server = { environmentId: EnvironmentId.make("server"), label: "Server" };
const docs = { environmentId: laptop.environmentId, id: ProjectId.make("docs"), title: "Docs" };

it("names the machine only when there is more than one", () => {
  expect(projectOptions([docs], [laptop])).toEqual([{ value: "laptop:docs", label: "Docs" }]);
  expect(projectOptions([docs], [laptop, server])).toEqual([
    { value: "laptop:docs", label: "Docs · Laptop" },
  ]);
});

it("leaves out a machine it does not know", () => {
  const elsewhere = { environmentId: EnvironmentId.make("other"), label: "Other" };
  expect(projectOptions([docs], [server, elsewhere])[0]?.label).toBe("Docs");
});
