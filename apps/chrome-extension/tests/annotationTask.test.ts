import { beforeEach, expect, mock, test } from "bun:test";
import { getFunctionName, type FunctionReference } from "convex/server";

const mutation = mock(async (fn: FunctionReference<"mutation">, args: object) => {
  calls.push({ name: getFunctionName(fn), args });
  return "new-task";
});
const calls: Array<{ name: string; args: object }> = [];
const client = { mutation, query: async () => "me" };

mock.module("../src/background/convex", () => ({
  getCreatorInitials: async () => "EV",
  withAuth: async (fn: (c: typeof client) => Promise<object>) => {
    try {
      return { ok: true, ...(await fn(client)) };
    } catch {
      return { ok: false, code: "convex_error" };
    }
  },
}));
mock.module("../src/background/repo-matching", () => ({
  resolveRepoForUrl: async () => "repo",
}));

const { saveAnnotationTask } = await import("../src/background/handlers");
const pin = { title: "Fix footer", pageUrl: "https://example.com", pinId: "pin" };

beforeEach(() => {
  calls.length = 0;
  mutation.mockClear();
});

test("a new annotation creates one task and returns its link", async () => {
  const result = await saveAnnotationTask({ ...pin, target: { kind: "create" } });
  expect(result).toMatchObject({ ok: true, taskId: "new-task" });
  expect(calls.map((call) => call.name)).toEqual(["agentTasks:createQuickTask"]);
});

test("editing a linked annotation updates its original task", async () => {
  const target = { kind: "update" as const, taskId: "existing" };
  const result = await saveAnnotationTask({ ...pin, target });
  expect(result).toMatchObject({ ok: true, taskId: "existing" });
  expect(calls).toEqual([{
    name: "agentTasks:update",
    args: { id: "existing", title: pin.title, description: "Fix footer\n\n**Page:** https://example.com" },
  }]);
});

test("rejected edits cannot fall back to creating another task", async () => {
  mutation.mockRejectedValueOnce(new Error("Task not found"));
  const target = { kind: "update" as const, taskId: "missing" };
  expect(await saveAnnotationTask({ ...pin, target })).toMatchObject({ ok: false });
  expect(mutation).toHaveBeenCalledTimes(1);
});
