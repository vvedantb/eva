import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, mkdirSync, chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { CONTENTS_COLLECTOR, differencesFromCloud, parseContents, type PreparedContents } from "../convex/_repoSnapshots/contents";

let folder = "";

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "eva-contents-"));
});

afterEach(() => {
  rmSync(folder, { recursive: true });
});

function program(name: string, script: string): void {
  mkdirSync(join(folder, "bin"), { recursive: true });
  const path = join(folder, "bin", name);
  writeFileSync(path, `#!/bin/sh\n${script}\n`);
  chmodSync(path, 0o755);
}

function convexBackend(tables: { name: string; rows: number; deleted?: number; state?: string }[]): void {
  const path = join(folder, "repo", ".convex", "local", "default");
  mkdirSync(path, { recursive: true });
  const db = new DatabaseSync(join(path, "convex_local_backend.sqlite3"));
  db.exec("create table documents (id blob, ts integer, table_id blob, json_value text, deleted integer, prev_ts integer)");
  db.exec("create table persistence_globals (key text primary key, json_value text)");
  const tablesId = Buffer.alloc(16, 255);
  const write = db.prepare("insert into documents values (?, ?, ?, ?, ?, null)");
  db.prepare("insert into persistence_globals values ('tables_table_id', ?)").run(JSON.stringify(tablesId.toString("base64url")));
  tables.forEach(({ name, rows, deleted = 0, state = "active" }, index) => {
    const tableId = Buffer.alloc(16, index + 1);
    write.run(tableId, 1, tablesId, JSON.stringify({ name, state }), 0);
    for (let row = 0; row < rows + deleted; row += 1) {
      const id = Buffer.from(`${name}-${row}`);
      write.run(id, 1, tableId, "{}", 0);
      write.run(id, 2, tableId, "{}", row < rows ? 0 : 1);
    }
  });
  db.close();
}

function collect(): PreparedContents | null {
  const script = join(folder, "collector.mjs");
  const output = join(folder, "contents.json");
  writeFileSync(script, CONTENTS_COLLECTOR);
  const { exitCode, stderr } = Bun.spawnSync([Bun.which("node") ?? "node", "--no-warnings", script, join(folder, "repo"), output], {
    env: { HOME: folder, PATH: `${join(folder, "bin")}:/usr/bin:/bin` },
  });
  if (exitCode !== 0) throw new Error(stderr.toString());
  return parseContents(readFileSync(output, "utf8"));
}

describe("what a preparation of an app brought", () => {
  test("counts the live rows of the local Convex tables, and not Convex's own", () => {
    convexBackend([
      { name: "orders", rows: 5, deleted: 2 },
      { name: "empty", rows: 0 },
      { name: "_storage", rows: 3 },
      { name: "old", rows: 4, state: "deleting" },
    ]);
    expect(collect()?.tables).toEqual([
      { name: "orders", rows: 5 },
      { name: "empty", rows: 0 },
    ]);
  });

  test("asks Docker nothing when it does not run, because the question starts it on a computer", () => {
    program("pgrep", "exit 1");
    program("docker", `echo "$1 at $DOCKER_HOST" >> ${folder}/asked`);
    program("supabase", "docker info");
    expect(collect()).toMatchObject({ containers: [], tables: [] });
    expect(readFileSync(join(folder, "asked"), "utf8")).toBe("info at unix:///dev/null\n--version at unix:///dev/null\n");
  });

  test("a database that does not answer is unknown, not empty", () => {
    program("pgrep", "exit 0");
    program("docker", `[ "$1" = ps ] && echo 'a1 postgres:17' && exit
[ "$1" = exec ] && exit 1`);
    const contents = collect();
    expect(contents).toMatchObject({ containers: ["postgres:17"], tables: null });
    if (!contents) throw new Error("Nothing recorded");
    expect(differencesFromCloud({ ...contents, tables: [{ name: "orders", rows: 500 }] }, contents)).toEqual([]);
  });

  test("names the images of the containers and adds up the rows of their databases", () => {
    program("pgrep", "exit 0");
    program(
      "docker",
      `[ "$1" = --version ] && echo "Docker version 29.1.3" && exit
[ "$1" = ps ] && printf 'a1 public.ecr.aws/supabase/postgres:17\\nb2 postgres:17\\nc3 redis:8\\nd4 no-shell:1\\n' && exit
case "$4" in a1) printf '120 public.orders\\n3 public.my table\\n';; b2) echo '30 public.orders';; d4) exit 126;; esac`,
    );
    const contents = collect();
    expect(contents?.containers).toEqual(["no-shell:1", "postgres:17", "redis:8"]);
    expect(contents?.tables).toEqual([
      { name: "public.orders", rows: 150 },
      { name: "public.my table", rows: 3 },
    ]);
    expect(contents?.tools).toContainEqual({ name: "docker", version: "29.1.3" });
  });
});

describe("differences between a computer's copy and the cloud's", () => {
  const cloud: PreparedContents = {
    tools: [{ name: "node", version: "24.22.3" }, { name: "rg", version: "15.1.0" }, { name: "code-server", version: "4.132.0" }],
    containers: ["postgres:17", "redis:8"],
    tables: [{ name: "orders", rows: 4_000 }, { name: "users", rows: 250 }, { name: "flags", rows: 4 }],
  };

  test("a copy made some days later, with other small numbers, is the same", () => {
    const later: PreparedContents = {
      tools: [{ name: "node", version: "24.24.0" }, { name: "rg", version: "14.1.0" }, { name: "code-server", version: "4.132.0" }],
      containers: ["postgres:17", "redis:8", "extra:1"],
      tables: [{ name: "orders", rows: 4_350 }, { name: "users", rows: 260 }],
    };
    expect(differencesFromCloud(cloud, later)).toEqual([]);
  });

  test("names what is missing on each side", () => {
    const other: PreparedContents = {
      tools: [{ name: "node", version: "22.1.0" }, { name: "rg", version: "15.1.0" }],
      containers: ["postgres:17"],
      tables: [{ name: "orders", rows: 0 }, { name: "audit", rows: 900 }],
    };
    expect(differencesFromCloud(cloud, other)).toEqual([
      "no code-server",
      "another version of node",
      "not running: redis:8",
      "no data in orders, users",
      "the cloud has no data in audit",
    ]);
  });

  test("names a big gap in the rows when each table has some", () => {
    const partial = { ...cloud, tables: [{ name: "orders", rows: 900 }, { name: "users", rows: 250 }] };
    expect(differencesFromCloud(cloud, partial)).toEqual(["1150 rows of data, but 4254 in the cloud"]);
  });
});
