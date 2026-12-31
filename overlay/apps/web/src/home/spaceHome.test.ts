import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { resolveSpaceHome } from "./spaceHome";

const mac = { environmentId: EnvironmentId.make("mac"), label: "Mac" };
const server = { environmentId: EnvironmentId.make("server"), label: "Server" };

it.each([
  { when: "nothing is saved", machines: [server, mac], saved: null, home: mac, unavailable: null },
  {
    when: "the saved machine is connected",
    machines: [mac, server],
    saved: server,
    home: server,
    unavailable: null,
  },
  {
    when: "the saved machine is gone",
    machines: [mac],
    saved: server,
    home: mac,
    unavailable: "Server",
  },
  {
    when: "no machine is connected",
    machines: [],
    saved: null,
    home: undefined,
    unavailable: null,
  },
])("picks where new spaces are saved when $when", ({ machines, saved, home, unavailable }) => {
  expect(resolveSpaceHome(machines, saved, mac.environmentId)).toEqual({ home, unavailable });
});

it.each([
  {
    when: "it is connected",
    machines: [mac, server],
    saved: null,
    home: server,
    unavailable: null,
  },
  { when: "it is gone", machines: [mac], saved: null, home: mac, unavailable: "server" },
  {
    when: "another machine was picked",
    machines: [mac, server],
    saved: mac,
    home: mac,
    unavailable: null,
  },
])("uses the default machine set at build when $when", ({ machines, saved, home, unavailable }) => {
  expect(resolveSpaceHome(machines, saved, mac.environmentId, "server")).toEqual({
    home,
    unavailable,
  });
});

it("ignores a blank default machine", () => {
  expect(resolveSpaceHome([server, mac], null, mac.environmentId, "")).toEqual({
    home: mac,
    unavailable: null,
  });
});
