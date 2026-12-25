import { expect, test } from "bun:test";
import {
  loadSandboxFileList,
  releaseSandboxFileList,
  sandboxFileListState,
} from "./sandboxFileListStore";

type Fetch = Parameters<typeof loadSandboxFileList>[1];
type Result = Awaited<ReturnType<Fetch>>;

const list = (...paths: string[]): Result => ({
  status: "ok",
  root: "/repo",
  paths,
  truncated: false,
});

function request() {
  const { promise, resolve, reject } = Promise.withResolvers<Result>();
  let calls = 0;
  const fetchList = () => {
    calls++;
    return promise;
  };
  return { fetchList, resolve, reject, calls: () => calls };
}

test("hover, focus and open share one request", async () => {
  const { fetchList, resolve, calls } = request();
  const first = loadSandboxFileList("shared", fetchList);
  await loadSandboxFileList("shared", fetchList);
  expect(sandboxFileListState("shared").kind).toBe("loading");
  resolve(list("a.ts"));
  await first;
  expect(calls()).toBe(1);
  expect(sandboxFileListState("shared")).toMatchObject({
    kind: "loaded",
    paths: ["a.ts"],
    version: 1,
  });
});

test("a refresh keeps the list on screen and moves the version only on a change", async () => {
  await loadSandboxFileList("refresh", async () => list("a.ts"));
  const { fetchList, resolve } = request();
  const refresh = loadSandboxFileList("refresh", fetchList);
  expect(sandboxFileListState("refresh")).toMatchObject({
    kind: "loaded",
    paths: ["a.ts"],
    isRefreshing: true,
  });
  resolve(list("a.ts"));
  await refresh;
  expect(sandboxFileListState("refresh")).toMatchObject({
    version: 1,
    isRefreshing: false,
  });
  await loadSandboxFileList("refresh", async () => list("a.ts", "b.ts"));
  expect(sandboxFileListState("refresh")).toMatchObject({ version: 2 });
});

test("a dropped connection shows an error, and a retry loads the list", async () => {
  const { fetchList, reject } = request();
  const load = loadSandboxFileList("dropped", fetchList);
  reject(new Error("Connection lost while action was in flight"));
  await load;
  expect(sandboxFileListState("dropped")).toEqual({
    kind: "error",
    message: "Connection lost while action was in flight",
  });
  await loadSandboxFileList("dropped", async () => list("a.ts"));
  expect(sandboxFileListState("dropped").kind).toBe("loaded");
});

test("an answer from before the sandbox stopped does not replace the new load", async () => {
  const stale = request();
  const fresh = request();
  const first = loadSandboxFileList("restart", stale.fetchList);
  releaseSandboxFileList("restart");
  expect(sandboxFileListState("restart").kind).toBe("idle");
  const second = loadSandboxFileList("restart", fresh.fetchList);
  stale.resolve({ status: "not_running" });
  await first;
  expect(sandboxFileListState("restart").kind).toBe("loading");
  fresh.resolve(list("a.ts"));
  await second;
  expect(sandboxFileListState("restart").kind).toBe("loaded");
});

test("a stop during a refresh keeps the loaded list", async () => {
  await loadSandboxFileList("stop", async () => list("a.ts"));
  const { fetchList, resolve } = request();
  const refresh = loadSandboxFileList("stop", fetchList);
  releaseSandboxFileList("stop");
  resolve({ status: "not_running" });
  await refresh;
  expect(sandboxFileListState("stop")).toMatchObject({
    kind: "loaded",
    paths: ["a.ts"],
    isRefreshing: false,
  });
});
