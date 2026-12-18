import { expect, test } from "bun:test";
import { mcpFixture } from "./_helpers/mcpFixture";

test("ping and direct Eva calls skip discovery while enforcing visibility and argument checks", async () => {
  const { request, discoveries } = await mcpFixture();
  expect((await request("ping")).body).toContain('"result":{}');
  const call = (name: string) => request("tools/call", { name, arguments: {} });
  expect((await call("get_document")).body).toContain("Invalid arguments");
  expect((await call("ask_teammate")).body).toContain("not found");
  expect(discoveries()).toBe(0);
  expect((await call("supabase_execute_sql")).body).toContain("not found");
  expect(discoveries()).toBe(1);
});

test("initialization advertises tools and catalog requests retain full discovery", async () => {
  const { request, discoveries } = await mcpFixture();
  const init = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  });
  expect(init.body).toContain('"tools":{"listChanged":true}');
  expect(discoveries()).toBe(1);
  const list = await request("tools/list");
  expect(list.body).toContain('"name":"execute"');
  expect(list.body).toContain('"name":"get_document"');
  expect(list.body).not.toContain('"name":"ask_teammate"');
  expect(discoveries()).toBe(2);
  const search = await request("tools/call", {
    name: "search_tools", arguments: { query: "get_document" },
  });
  expect(search.body).toContain("get_document");
  expect(discoveries()).toBe(3);
});
