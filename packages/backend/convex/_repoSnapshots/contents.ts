import { v, type Infer } from "convex/values";
import { z } from "zod";

const CONTENTS_FILE = "/tmp/eva-contents.json";
const COLLECTOR_FILE = "/tmp/eva-contents.mjs";
const COLLECTOR_TIMEOUT_SECONDS = 120;
const MAX_TABLES = 2_000;
const MAX_CONTAINERS = 200;

const TOOLS_THAT_APPS_RUN_ON = "node pnpm yarn python3 supabase".split(" ");
const OTHER_TOOLS =
  "git git-lfs gh rg fd jq docker code-server claude codex opencode agent-browser convex".split(" ");
/** What a chat finds in the cloud and on a person's computer. */
export const TOOLS = [...TOOLS_THAT_APPS_RUN_ON, ...OTHER_TOOLS];

const SCHEMAS_OF_SUPABASE =
  "_analytics _realtime auth cron extensions net realtime storage supabase_functions supabase_migrations vault".split(" ");

export const preparedContentsFields = {
  tools: v.array(v.object({ name: v.string(), version: v.string() })),
  containers: v.union(v.array(v.string()), v.null()),
  tables: v.union(v.array(v.object({ name: v.string(), rows: v.number() })), v.null()),
};
export const preparedContentsValidator = v.object(preparedContentsFields);
export type PreparedContents = Infer<typeof preparedContentsValidator>;

const contentsSchema = z.object({
  tools: z.array(z.object({ name: z.string(), version: z.string() })),
  containers: z.array(z.string()).max(MAX_CONTAINERS).nullable(),
  tables: z.array(z.object({ name: z.string(), rows: z.number() })).max(MAX_TABLES).nullable(),
});

const COUNT_POSTGRES_ROWS = `select (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1] || ' ' || schemaname || '.' || relname
from pg_stat_user_tables
where schemaname not in (${SCHEMAS_OF_SUPABASE.map((schema) => `'${schema}'`).join(", ")})
  and has_schema_privilege(schemaname, 'usage') and has_table_privilege(relid, 'select')`;

const POSTGRES_COMMAND = `[ -n "$PGDATA" ] || command -v postgres >/dev/null || exit 0
for user in postgres "$POSTGRES_USER"; do
  psql -U "$user" -d "\${POSTGRES_DB:-$user}" -Atc "$COUNT_ROWS" 2>/dev/null && exit 0
done
exit 1`;

const COUNT_CONVEX_ROWS = `select hex(table_id) as id, sum(deleted = 0) as rows
from (select table_id, id, deleted, max(ts) from documents group by table_id, id)
group by table_id`;

const CONVEX_TABLES = `select hex(id) as id, json_value as value, deleted
from (select id, json_value, deleted, max(ts) from documents where hex(table_id) = ? group by id)`;

/**
 * Runs in a sandbox and writes what an app has there: the tools, the images of the
 * running containers, and the number of rows in each Postgres and local Convex
 * table. No row leaves the sandbox. What it cannot find out is null, because an
 * unknown number must not look like missing data. It asks Docker only when that
 * runs: on a computer, a first question would start it in each later chat too. The
 * Supabase tool asks Docker even for its version.
 */
export const CONTENTS_COLLECTOR = `import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [root, output] = process.argv.slice(2);
const run = (command, args, seconds, env = process.env) =>
  execFileSync(command, args, { encoding: "utf8", env, timeout: seconds * 1000, stdio: ["ignore", "pipe", "ignore"] });
const lines = (text) => text.split("\\n").filter(Boolean);

function known(find) {
  try {
    return find();
  } catch (error) {
    console.error("not known: " + error.message);
    return null;
  }
}

function versionOf(name) {
  try {
    return run(name, ["--version"], 20, { ...process.env, DOCKER_HOST: "unix:///dev/null" }).match(/\\d+(\\.\\d+)+/)?.[0] ?? "";
  } catch (error) {
    return error.code === "ENOENT" ? null : "";
  }
}

function runningContainers() {
  try {
    run("pgrep", ["-x", "dockerd"], 20);
  } catch {
    return [];
  }
  return lines(run("docker", ["ps", "--format", "{{.ID}} {{.Image}}"], 20)).map((line) => line.split(" "));
}

function postgresRows(container) {
  const env = "COUNT_ROWS=" + ${JSON.stringify(COUNT_POSTGRES_ROWS)};
  try {
    return lines(run("docker", ["exec", "-e", env, container, "sh", "-c", ${JSON.stringify(POSTGRES_COMMAND)}], 60));
  } catch (error) {
    const hasNoShell = error.status === 126 || error.status === 127;
    if (hasNoShell) return [];
    throw error;
  }
}

function convexFiles(folder, depth) {
  let entries;
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.name === "convex_local_backend.sqlite3") return [path];
    return entry.isDirectory() && entry.name !== "node_modules" && entry.name !== ".git" && depth > 0
      ? convexFiles(path, depth - 1)
      : [];
  });
}

function countTables() {
  const counts = new Map();
  const add = (name, rows) => counts.set(name, (counts.get(name) ?? 0) + rows);
  for (const [container] of running) {
    for (const line of postgresRows(container)) {
      const space = line.indexOf(" ");
      add(line.slice(space + 1), Number(line.slice(0, space)));
    }
  }
  for (const file of [...convexFiles(root, 6), ...convexFiles(join(homedir(), ".convex"), 4)]) {
    const db = new DatabaseSync(file, { readOnly: true, timeout: 30_000 });
    const setting = db.prepare("select json_value as value from persistence_globals where key = 'tables_table_id'").get();
    const tablesId = Buffer.from(JSON.parse(setting.value), "base64url").toString("hex").toUpperCase();
    const rows = new Map(db.prepare(${JSON.stringify(COUNT_CONVEX_ROWS)}).all().map((row) => [row.id, row.rows]));
    for (const { id, value, deleted } of db.prepare(${JSON.stringify(CONVEX_TABLES)}).all(tablesId)) {
      if (deleted) continue;
      const { name, state, namespace } = JSON.parse(value);
      if (state === "active" && !namespace && !name.startsWith("_")) add(name, rows.get(id) ?? 0);
    }
  }
  return [...counts].map(([name, rows]) => ({ name, rows }));
}

const tools = ${JSON.stringify(TOOLS)}.flatMap((name) => {
  const version = versionOf(name);
  return version === null ? [] : [{ name, version }];
});
const running = known(runningContainers);
const containers = running && [...new Set(running.map(([, image]) => image.split("/").at(-1)))].sort();
const tables = running && known(countTables);
writeFileSync(output, JSON.stringify({ tools, containers, tables }));
`;

/** The lines of the preparation script that record the contents. They never fail it. */
export function recordContentsLines(root: string): string[] {
  return [
    'echo "SEEDRUN-STAGE:contents"',
    `rm -f ${CONTENTS_FILE}`,
    `cat > ${COLLECTOR_FILE} <<'EVA_COLLECTOR'\n${CONTENTS_COLLECTOR}EVA_COLLECTOR`,
    `timeout ${COLLECTOR_TIMEOUT_SECONDS} node --no-warnings ${COLLECTOR_FILE} ${root} ${CONTENTS_FILE} || echo "contents not recorded"`,
  ];
}

export const READ_CONTENTS_COMMAND = `cat ${CONTENTS_FILE} 2>/dev/null || true`;

/** Null when the preparation recorded nothing. */
export function parseContents(text: string): PreparedContents | null {
  try {
    return contentsSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

const NAMES_SHOWN = 3;
const MANY_ROWS = 100;
const BIG_GAP = 2;

function listed(text: string, names: string[]): string[] {
  if (names.length === 0) return [];
  const more = names.length - NAMES_SHOWN;
  return [`${text} ${names.slice(0, NAMES_SHOWN).join(", ")}${more > 0 ? ` and ${more} more` : ""}`];
}

type Tables = NonNullable<PreparedContents["tables"]>;

function filledOnlyIn(one: Tables, other: Tables): string[] {
  const filled = new Set(other.flatMap(({ name, rows }) => (rows > 0 ? [name] : [])));
  return one.flatMap(({ name, rows }) => (rows >= MANY_ROWS && !filled.has(name) ? [name] : []));
}

function differencesInData(cloud: Tables, here: Tables): string[] {
  const missing = filledOnlyIn(cloud, here);
  const extra = filledOnlyIn(here, cloud);
  if (missing.length + extra.length > 0) {
    return [...listed("no data in", missing), ...listed("the cloud has no data in", extra)];
  }
  const total = (tables: Tables) => tables.reduce((sum, { rows }) => sum + rows, 0);
  const [rowsHere, rowsInCloud] = [total(here), total(cloud)];
  const more = Math.max(rowsHere, rowsInCloud);
  const isBigGap = more >= MANY_ROWS && more > BIG_GAP * Math.min(rowsHere, rowsInCloud);
  return isBigGap ? [`${rowsHere} rows of data, but ${rowsInCloud} in the cloud`] : [];
}

/**
 * How a computer's copy of an app differs from the cloud's. The two are made at
 * different times from data that changes, so only a table that is empty on one side,
 * or a big gap in all rows, counts. For a tool that apps run on, its major version
 * counts too.
 */
export function differencesFromCloud(cloud: PreparedContents, here: PreparedContents): string[] {
  const major = (version: string) => version.split(".")[0];
  const versionsHere = new Map(here.tools.map(({ name, version }) => [name, version]));
  const hasOtherVersion = ({ name, version }: PreparedContents["tools"][number]) => {
    const versionHere = versionsHere.get(name);
    return Boolean(version && versionHere) && major(version) !== major(versionHere ?? "");
  };
  const names = (tools: PreparedContents["tools"]) => tools.map(({ name }) => name);
  const containersHere = here.containers;
  return [
    ...listed("no", names(cloud.tools.filter(({ name }) => !versionsHere.has(name)))),
    ...listed(
      "another version of",
      names(cloud.tools.filter((tool) => TOOLS_THAT_APPS_RUN_ON.includes(tool.name) && hasOtherVersion(tool))),
    ),
    ...(containersHere && cloud.containers
      ? listed("not running:", cloud.containers.filter((image) => !containersHere.includes(image)))
      : []),
    ...(here.tables && cloud.tables ? differencesInData(cloud.tables, here.tables) : []),
  ];
}
