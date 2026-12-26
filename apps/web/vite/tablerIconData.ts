import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const VIRTUAL_ID = "virtual:tabler-icon-data";
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

function buildModuleSource(): string {
  const require = createRequire(import.meta.url);
  const iconsDir = path.join(
    path.dirname(require.resolve("@tabler/icons-react/package.json")),
    "dist",
    "esm",
    "icons",
  );

  const source = readFileSync(require.resolve("@tabler/icons-react"), "utf8");
  const icons = new Map<string, string>();
  const definitions =
    /^const (__iconNode[\w$]*) = (.+);\r?\nconst (Icon\w+) = createReactComponent\("(outline|filled)", .+?, \1\);$/gm;
  for (const [, , node, name, variant] of source.matchAll(definitions)) {
    const nodes = node.replace(/ "key": "svg-\d+",?/g, "");
    icons.set(name, `${JSON.stringify(name)}:[${JSON.stringify(variant)},${nodes}]`);
  }

  const entries: string[] = [];
  for (const file of readdirSync(iconsDir)) {
    if (!/^Icon.+\.mjs$/.test(file)) continue;
    const name = file.slice(0, -".mjs".length);
    const entry = icons.get(name);
    if (!entry) {
      throw new Error(
        `tablerIconData: unexpected icon module shape in ${file}`,
      );
    }
    entries.push(entry);
  }

  return `export default {${entries.join(",")}};`;
}

export function tablerIconData(): Plugin {
  let cache: string | undefined;
  return {
    name: "eva-tabler-icon-data",
    resolveId: {
      filter: { id: /^virtual:tabler-icon-data$/ },
      handler(id) {
        if (id === VIRTUAL_ID) return RESOLVED_ID;
      },
    },
    load: {
      filter: { id: /^\0virtual:tabler-icon-data$/ },
      handler(id) {
        if (id === RESOLVED_ID) {
          cache ??= buildModuleSource();
          return cache;
        }
      },
    },
  };
}
