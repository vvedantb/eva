import { v, type Infer } from "convex/values";
import { z } from "zod";

const CONTENTS_FILE = "/tmp/eva-contents.json";
const COLLECTOR_FILE = "/tmp/eva-contents.mjs";
const COLLECTOR_TIMEOUT_SECONDS = 300;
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
  containers: v.array(v.string()),
  tables: v.array(v.object({ name: v.string(), rows: v.number() })),
};
export const preparedContentsValidator = v.object(preparedContentsFields);
export type PreparedContents = Infer<typeof preparedContentsValidator>;

const contentsSchema = z.object({
  tools: z.array(z.object({ name: z.string(), version: z.string() })),
  containers: z.array(z.string()).max(MAX_CONTAINERS),
  tables: z.array(z.object({ name: z.string(), rows: z.number() })).max(MAX_TABLES),
});

const COUNT_POSTGRES_ROWS = `select (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1] || ' ' || schemaname || '.' || relname
from pg_stat_user_tables
where schemaname not in (${SCHEMAS_OF_SUPABASE.map((schema) => `'${schema}'`).join(", ")})
  and has_schema_privilege(schemaname, 'usage') and has_table_privilege(relid, 'select')`;

const POSTGRES_COMMAND = `command -v psql >/dev/null || exit 0
for user in postgres "$POSTGRES_USER"; do
  psql -U "$user" -d "\${POSTGRES_DB:-$user}" -Atc "$COUNT_ROWS" 2>/dev/null && exit 0
done`;

const COUNT_CONVEX_ROWS = `select hex(table_id) as id, sum(deleted = 0) as rows
from (select table_id, id, deleted, max(ts) from documents group by table_id, id)
group by table_id`;

const CONVEX_TABLES = `select hex(id) as id, json_value as value, deleted
from (select id, json_value, deleted, max(ts) from documents where hex(table_id) = ? group by id)`;

/**
 * Runs in a sandbox and writes what an app has there: the tools, the images of the
 * running containers, and the number of rows in each Postgres and local Convex
 * table. No row leaves the sandbox. A count that takes too long ends it without a
 * result, because an unknown number must not look like missing data.
 */
export const CONTENTS_COLLECTOR = `import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const [root, output] = process.argv.slice(2);
const run = (command, args) => {
  try {
    return execFileSync(command, args, { encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "ignore"] });
  } catch (error) {
    if (error.code === "ETIMEDOUT") throw error;
    return "";
  }
};
const lines = (text) => text.split("\\n").filter(Boolean);

const tools = ${JSON.stringify(TOOLS)}.flatMap((name) => {
  const version = run(name, ["--version"]).match(/\\d+(\\.\\d+)+/)?.[0];
  return version ? [{ name, version }] : [];
});
const running = lines(run("docker", ["ps", "--format", "{{.ID}} {{.Image}}"])).map((line) => line.split(" "));
const containers = [...new Set(running.map(([, image]) => image.split("/").at(-1)))].sort();

const counts = new Map();
const add = (name, rows) => counts.set(name, (counts.get(name) ?? 0) + rows);
for (const [id] of running) {
  const env = "COUNT_ROWS=" + ${JSON.stringify(COUNT_POSTGRES_ROWS)};
  for (const line of lines(run("docker", ["exec", "-e", env, id, "sh", "-c", ${JSON.stringify(POSTGRES_COMMAND)}]))) {
    const space = line.indexOf(" ");
    add(line.slice(space + 1), Number(line.slice(0, space)));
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

const tables = [...counts].map(([name, rows]) => ({ name, rows }));
writeFileSync(output, JSON.stringify({ tools, containers, tables }));
`;

/** The lines of the preparation script that record the contents. They never fail it. */
export function recordContentsLines(root: string): string[] {
  const script = Buffer.from(CONTENTS_COLLECTOR, "utf8").toString("base64");
  return [
    'echo "SEEDRUN-STAGE:contents"',
    `rm -f ${CONTENTS_FILE}`,
    `{ echo ${script} | base64 -d > ${COLLECTOR_FILE} && timeout ${COLLECTOR_TIMEOUT_SECONDS} node --no-warnings ${COLLECTOR_FILE} ${root} ${CONTENTS_FILE}; } || echo "contents not recorded"`,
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

function filledOnlyIn(one: PreparedContents, other: PreparedContents): string[] {
  const filled = new Set(other.tables.flatMap(({ name, rows }) => (rows > 0 ? [name] : [])));
  return one.tables.flatMap(({ name, rows }) => (rows >= MANY_ROWS && !filled.has(name) ? [name] : []));
}

/**
 * How a computer's copy of an app differs from the cloud's. The two are made at
 * different times from data that changes, so only a table that is empty on one side,
 * or a big gap in all rows, counts. For a tool that apps run on, its major version
 * counts too.
 */
export function differencesFromCloud(cloud: PreparedContents, here: PreparedContents): string[] {
  const major = (version: string) => version.split(".")[0];
  const majorHere = new Map(here.tools.map(({ name, version }) => [name, major(version)]));
  const totals = [here, cloud].map(({ tables }) => tables.reduce((sum, { rows }) => sum + rows, 0));
  const [rowsHere = 0, rowsInCloud = 0] = totals;
  const onlyInCloud = filledOnlyIn(cloud, here);
  const onlyHere = filledOnlyIn(here, cloud);
  const isBigGap =
    onlyInCloud.length + onlyHere.length === 0 &&
    Math.max(...totals) >= MANY_ROWS &&
    Math.max(...totals) > BIG_GAP * Math.min(...totals);
  return [
    ...listed("no", cloud.tools.flatMap(({ name }) => (majorHere.has(name) ? [] : [name]))),
    ...listed(
      "another version of",
      cloud.tools.flatMap(({ name, version }) =>
        TOOLS_THAT_APPS_RUN_ON.includes(name) && majorHere.has(name) && majorHere.get(name) !== major(version) ? [name] : [],
      ),
    ),
    ...listed("not running:", cloud.containers.filter((image) => !here.containers.includes(image))),
    ...listed("no data in", onlyInCloud),
    ...listed("the cloud has no data in", onlyHere),
    ...(isBigGap ? [`${rowsHere} rows of data, but ${rowsInCloud} in the cloud`] : []),
  ];
}
