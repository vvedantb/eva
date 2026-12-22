#!/usr/bin/env node
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCOPE = ["apps", "packages"];
const SKIP_DIRS = new Set([
  "node_modules", "dist", "build", "out", ".next", ".expo", ".turbo", ".vercel", ".output", "coverage", "android", "ios",
]);
const EXEMPTION = /:not\([^)]*\[class\*=["']?scroll-fade["']?\]/;
const ZERO_DURATION =
  /(?:^|;)\s*(?:animation-duration\s*:\s*0(?:m?s)?\s*(?:!important)?\s*(?:;|$)|animation\s*:[^;]*(?<![\w.-])0m?s\b)/;

function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    else if (depth === 0 && separator.test(ch)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function lastCompound(selector) {
  const compounds = splitTopLevel(selector, /[\s>+~]/);
  return compounds[compounds.length - 1] ?? "";
}

function matchesEveryElement(selector) {
  const compound = lastCompound(selector);
  if (/::|:(?:before|after)\b/.test(compound)) return false;
  return compound.startsWith("*") && !EXEMPTION.test(compound);
}

export function findViolations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""));
  const violations = [];
  const stack = [];
  let buffer = "";
  let line = 1;
  let ruleLine = 1;
  for (const ch of text) {
    if (ch === "\n") line++;
    if (ch === "{") {
      stack.push({ prelude: buffer.trim(), body: "", line: ruleLine });
      buffer = "";
      ruleLine = line;
    } else if (ch === "}") {
      const rule = stack.pop();
      if (rule) {
        rule.body += buffer;
        if (ZERO_DURATION.test(rule.body)) {
          for (const selector of splitTopLevel(rule.prelude, /,/)) {
            if (matchesEveryElement(selector)) violations.push({ line: rule.line, selector });
          }
        }
      }
      buffer = "";
      ruleLine = line;
    } else if (ch === ";" && stack.length > 0) {
      stack[stack.length - 1].body += `${buffer};`;
      buffer = "";
      ruleLine = line;
    } else {
      if (buffer.trim() === "" && ch.trim() !== "") ruleLine = line;
      buffer += ch;
    }
  }
  return violations;
}

function cssFiles(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) cssFiles(join(dir, entry.name), out);
    } else if (entry.name.endsWith(".css")) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

function main() {
  const failures = [];
  for (const file of SCOPE.flatMap((dir) => cssFiles(join(root, dir)))) {
    for (const { line, selector } of findViolations(readFileSync(file, "utf8"))) {
      failures.push(`${relative(root, file).replaceAll("\\", "/")}:${line}  ${selector.replace(/\s+/g, " ")}`);
    }
  }
  if (failures.length === 0) return;
  console.error(
    [
      "check-scroll-fade-motion: a rule sets a 0s animation on every element without exempting scroll fades.",
      "Scroll fades are scroll-driven animations; a 0s duration pins them at full fade when the list is at the top.",
      'Add :not([class*="scroll-fade"]) to the universal selector:',
      ...failures.map((failure) => `  ${failure}`),
    ].join("\n"),
  );
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
