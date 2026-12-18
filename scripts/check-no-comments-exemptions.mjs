import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = path.join(ROOT, ".oxlintrc.json");
const RULE = "vvedantb/no-comments";

export function exemptionFiles(config) {
  const files = [];
  for (const override of config.overrides ?? []) {
    const level = override.rules?.[RULE];
    if (level === undefined || level === "error") continue;
    for (const file of override.files ?? []) files.push(file);
  }
  return files;
}

function main() {
  const exempt = exemptionFiles(JSON.parse(readFileSync(CONFIG, "utf8")));
  if (exempt.length === 0) {
    console.log(`check-no-comments-exemptions: OK — ${RULE} is an error everywhere.`);
    return 0;
  }
  for (const file of exempt) {
    console.error(
      `check-no-comments-exemptions: ${file} weakens ${RULE} in .oxlintrc.json. Say it in code instead and remove the override.`,
    );
  }
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
