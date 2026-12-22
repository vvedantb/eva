import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";

const KEEP_LANGS = [
  "astro", "bat", "c", "clojure", "cmake", "cpp", "csharp", "css", "csv", "dart",
  "diff", "docker", "dotenv", "elixir", "erlang", "fish", "fsharp", "git-commit",
  "git-rebase", "go", "graphql", "groovy", "handlebars", "haskell", "hcl", "html",
  "http", "ini", "java", "javascript", "jinja", "json", "json5", "jsonc", "jsonl",
  "jsx", "julia", "kotlin", "latex", "less", "liquid", "log", "lua", "make",
  "markdown", "mdx", "nginx", "nix", "objective-c", "ocaml", "perl", "php",
  "powershell", "prisma", "proto", "python", "r", "regexp", "ruby", "rust", "sass",
  "scala", "scss", "shellscript", "shellsession", "solidity", "sql", "svelte",
  "swift", "terraform", "tex", "toml", "tsx", "typescript", "vue", "xml", "yaml", "zig",
];

const KEEP_THEMES = new Set(["github-dark", "github-light"]);

const LANG_RE = /[\\/]@shikijs[\\/]langs[\\/]dist[\\/]([\w.-]+)\.mjs$/;
const THEME_RE = /[\\/]@shikijs[\\/]themes[\\/]dist[\\/]([\w.-]+)\.mjs$/;
const GRAMMAR_RE = /^const lang = Object\.freeze\(JSON\.parse\(/m;
const THEME_HEADER_RE = /^\/\* Theme: /;
const IMPORT_RE = /^import \w+ from '\.\/([\w.-]+)\.mjs'$/gm;

const GrammarHeader = z.object({
  name: z.string(),
  displayName: z.string().optional(),
  scopeName: z.string(),
  aliases: z.array(z.string()).optional(),
});

const ThemeHeader = z.object({
  name: z.string(),
  displayName: z.string().optional(),
  type: z.enum(["light", "dark"]),
  colors: z.object({ "editor.background": z.string().optional(), "editor.foreground": z.string().optional() }).optional(),
});

function jsonLiteral<T>(id: string, schema: z.ZodType<T>): T {
  const literal = readFileSync(id, "utf8").match(/JSON\.parse\(("(?:[^"\\]|\\.)*")\)/)?.[1];
  if (literal === undefined) throw new Error(`shikiTrim: unexpected module shape in ${id}`);
  return schema.parse(JSON.parse(z.string().parse(JSON.parse(literal))));
}

function keptLanguages(dir: string) {
  const available = new Set(readdirSync(dir).filter((file) => file.endsWith(".mjs")).map((file) => file.slice(0, -4)));
  const missing = KEEP_LANGS.filter((lang) => !available.has(lang));
  if (missing.length > 0) throw new Error(`shikiTrim: unknown languages ${missing.join(", ")}`);
  const kept = new Set<string>();
  const queue = [...KEEP_LANGS];
  for (let lang = queue.pop(); lang !== undefined; lang = queue.pop()) {
    if (kept.has(lang)) continue;
    kept.add(lang);
    for (const [, dependency] of readFileSync(path.join(dir, `${lang}.mjs`), "utf8").matchAll(IMPORT_RE)) queue.push(dependency);
  }
  return kept;
}

export function shikiTrim(): Plugin {
  let kept: Set<string> | undefined;
  return {
    name: "eva-shiki-trim",
    apply: "build",
    load: {
      filter: { id: /[\\/]@shikijs[\\/](langs|themes)[\\/]dist[\\/][\w.-]+\.mjs$/ },
      handler(id) {
        const lang = id.match(LANG_RE)?.[1];
        if (lang !== undefined) {
          kept ??= keptLanguages(path.dirname(id));
          if (kept.has(lang) || !GRAMMAR_RE.test(readFileSync(id, "utf8"))) return null;
          const { name, displayName, scopeName, aliases } = jsonLiteral(id, GrammarHeader);
          return `export default [Object.freeze(${JSON.stringify({ name, displayName, scopeName, aliases, patterns: [], repository: {} })})];`;
        }
        const theme = id.match(THEME_RE)?.[1];
        if (theme === undefined || KEEP_THEMES.has(theme) || !THEME_HEADER_RE.test(readFileSync(id, "utf8"))) return null;
        const { name, displayName, type, colors } = jsonLiteral(id, ThemeHeader);
        return `export default Object.freeze(${JSON.stringify({ name, displayName, type, colors, tokenColors: [] })});`;
      },
    },
  };
}
