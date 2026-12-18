import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { createRequire } from "module";
import { dirname, extname, join } from "path";
import { fileURLToPath } from "url";
import { gzipSync } from "zlib";

const backendRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = join(backendRoot, "../../apps/web");
const entry = join(webRoot, "src/previewCommentsEmbed/main.tsx");
const portalTarget = join(webRoot, "src/previewCommentsEmbed/radixPortal.ts");
const outJs = join(backendRoot, "preview-annotation-src/.build/comments-ui.js");
const outTs = join(backendRoot, "convex/_sandbox_runtime/previewCommentsUi.generated.ts");

const fromVite = createRequire(createRequire(join(webRoot, "package.json")).resolve("@tailwindcss/vite"));
const fromNode = createRequire(fromVite.resolve("@tailwindcss/node"));
const { compile, optimize } = await import(fromVite.resolve("@tailwindcss/node"));
const { Scanner } = await import(fromNode.resolve("@tailwindcss/oxide"));
const fromKit = createRequire(createRequire(join(webRoot, "package.json")).resolve("@vvedantb/ui"));

const BANNED = ["@tanstack/react-router", "@clerk/", "shiki", "mermaid", "katex", "streamdown", "@pierre/diffs"];
const MAX_GZIP_KIB = 300;
const CSS_PLACEHOLDER = "__EVA_COMMENTS_UI_CSS__";

const RADIX_DEFAULT = "globalThis?.document?.body";
const radixPortal = {
  name: "radix-portal-target",
  setup(build) {
    build.onLoad({ filter: /@radix-ui[\\/]react-portal[\\/]dist[\\/]index\.mjs$/ }, (args) => {
      const source = readFileSync(args.path, "utf8");
      if (!source.includes(RADIX_DEFAULT)) {
        throw new Error("@radix-ui/react-portal changed: cannot point its default container at the shadow root");
      }
      return {
        loader: "js",
        resolveDir: dirname(args.path),
        contents:
          `import { embedPortalTarget as __evaPortalTarget } from ${JSON.stringify(portalTarget)};\n` +
          source.replace(RADIX_DEFAULT, "__evaPortalTarget()"),
      };
    });
  },
};

const DEDUPE = ["react", "react-dom", "convex", "convex-helpers", "sonner", "@vvedantb/ui", "motion"];
const PURE = /\/packages\/(backend|shared)\/|\/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?(ai|@ai-sdk\/[\w-]+|zod)\//;

const appResolution = {
  name: "app-resolution",
  setup(build) {
    build.onResolve({ filter: /.*/ }, async (args) => {
      if (args.pluginData === "app-resolution" || args.namespace !== "file") return undefined;
      const deduped = DEDUPE.some((name) => args.path === name || args.path.startsWith(`${name}/`));
      const resolved = await build.resolve(args.path, {
        kind: args.kind,
        importer: args.importer,
        resolveDir: deduped ? webRoot : args.resolveDir,
        pluginData: "app-resolution",
      });
      if (resolved.errors.length > 0) return undefined;
      return { ...resolved, sideEffects: PURE.test(resolved.path) ? false : resolved.sideEffects };
    });
  },
};

const embedCss = {
  name: "embed-css",
  setup(build) {
    build.onResolve({ filter: /\.generated\.css$/ }, (args) => ({ path: args.path, namespace: "embed-css" }));
    build.onLoad({ filter: /.*/, namespace: "embed-css" }, () => ({
      loader: "js",
      contents: `export default ${JSON.stringify(CSS_PLACEHOLDER)};`,
    }));
    build.onResolve({ filter: /\?(worker|url|raw)$/ }, (args) => {
      throw new Error(`${args.path} (from ${args.importer}) is not supported in the comments UI bundle`);
    });
  },
};

const result = await esbuild.build({
  entryPoints: [entry],
  absWorkingDir: webRoot,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  external: ["fs"],
  jsx: "automatic",
  tsconfig: join(webRoot, "tsconfig.json"),
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.DEV": "false",
    "import.meta.env.PROD": "true",
    "import.meta.env.MODE": '"production"',
  },
  loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".woff2": "empty" },
  plugins: [embedCss, radixPortal, appResolution],
  logLevel: "warning",
});

const output = Object.values(result.metafile.outputs)[0];
const inputs = Object.entries(output.inputs)
  .filter(([, input]) => input.bytesInOutput > 0)
  .map(([path]) => path);
const banned = inputs.filter((path) => BANNED.some((name) => path.includes(`node_modules/${name}`) || path.includes(`/${name}@`)));
if (banned.length > 0) {
  console.error(`Comments UI bundle pulls in ${banned[0]} through:\n  ` + importChain(banned[0]).join("\n  "));
  process.exit(1);
}

function importChain(target) {
  const start = Object.keys(result.metafile.inputs).find((path) => path.endsWith("previewCommentsEmbed/main.tsx"));
  const previous = new Map([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === target) break;
    for (const { path } of result.metafile.inputs[current]?.imports ?? []) {
      if (previous.has(path)) continue;
      previous.set(path, current);
      queue.push(path);
    }
  }
  const chain = [];
  for (let node = target; node; node = previous.get(node)) chain.unshift(node);
  return chain;
}
const cssImports = inputs.filter((path) => path.endsWith(".css") && !path.startsWith("embed-css:"));

const sources = inputs
  .filter((path) => /\.(m?js|tsx?|jsx)$/.test(path) && !path.includes(":"))
  .map((path) => join(webRoot, path));

const globals = readFileSync(join(webRoot, "src/globals.css"), "utf8");
const cssInput = [
  globals
    .replace('@import "tailwindcss";', '@import "tailwindcss" source(none);')
    .replace(/^@source .*$/gm, ""),
  `@import ${JSON.stringify(fromKit.resolve("sonner/dist/styles.css"))};`,
  ...cssImports.map((path) => `@import ${JSON.stringify(join(webRoot, path))};`),
].join("\n");

const compiler = await compile(cssInput, {
  base: join(webRoot, "src"),
  onDependency: () => {},
});
const scanner = new Scanner({ sources: [] });
const candidates = scanner.scanFiles(
  sources.map((file) => ({ content: readFileSync(file, "utf8"), extension: extname(file).slice(1) })),
);

const css = unwrapPropertyFallback(
  toShadowSelectors(optimize(compiler.build(candidates), { minify: true }).code),
);

function toShadowSelectors(text) {
  let out = "";
  let prelude = "";
  const stack = [];
  for (const char of text) {
    if (stack.at(-1) === "style") {
      out += char;
      if (char === "{") stack.push("style");
      if (char === "}") stack.pop();
      continue;
    }
    if (char === "{") {
      const isAt = prelude.trimStart().startsWith("@");
      out += isAt
        ? prelude
        : prelude
            .replace(/:root\b/g, ".eva-root")
            .replace(/(^|[\s,>+~(])(html|body)(?![\w-])/g, "$1.eva-root");
      out += char;
      stack.push(isAt ? "at" : "style");
      prelude = "";
      continue;
    }
    if (char === "}" || char === ";") {
      out += prelude + char;
      prelude = "";
      if (char === "}") stack.pop();
      continue;
    }
    prelude += char;
  }
  return out + prelude;
}

function unwrapPropertyFallback(text) {
  const start = text.indexOf("@layer properties{@supports");
  if (start === -1) return text;
  const open = text.indexOf("{", text.indexOf("@supports", start));
  let depth = 0;
  let end = open;
  for (; end < text.length; end += 1) {
    if (text[end] === "{") depth += 1;
    if (text[end] === "}") depth -= 1;
    if (depth === 0) break;
  }
  return text.slice(0, start) + "@layer properties{" + text.slice(open + 1, end) + text.slice(end + 1);
}

const js = result.outputFiles[0].text.replace(JSON.stringify(CSS_PLACEHOLDER), JSON.stringify(css));
if (js === result.outputFiles[0].text) throw new Error("The comments UI CSS placeholder was not found");

mkdirSync(dirname(outJs), { recursive: true });
writeFileSync(outJs, js);
writeFileSync(
  outTs,
  "// Generated by packages/backend/scripts/build-comments-ui.mjs. Do not edit.\n" +
    `export const PREVIEW_COMMENTS_UI_SCRIPT = ${JSON.stringify(js)};\n`,
);

const gzipKib = gzipSync(js).length / 1024;
console.log(
  `comments-ui: ${(js.length / 1024).toFixed(0)} KiB, ${gzipKib.toFixed(0)} KiB gzip (css ${(css.length / 1024).toFixed(0)} KiB), ${inputs.length} modules`,
);
if (gzipKib > MAX_GZIP_KIB) {
  console.error(`comments-ui is over its ${MAX_GZIP_KIB} KiB gzip budget`);
  process.exit(1);
}

if (process.argv.includes("--analyze")) {
  const byPackage = new Map();
  for (const [path, input] of Object.entries(output.inputs)) {
    const match = path.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/);
    const key = match ? match[1] : path.replace(/^src\/([^/]+\/[^/]+).*$/, "src/$1");
    byPackage.set(key, (byPackage.get(key) ?? 0) + input.bytesInOutput);
  }
  for (const [key, bytes] of [...byPackage].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    console.log(`${(bytes / 1024).toFixed(1).padStart(8)} KiB  ${key}`);
  }
}

const traceArg = process.argv.find((arg) => arg.startsWith("--trace="));
if (traceArg) {
  const name = traceArg.slice("--trace=".length);
  const hits = inputs.filter((path) => path.includes(name));
  for (const [path, input] of Object.entries(result.metafile.inputs)) {
    for (const imported of input.imports) {
      if (imported.path.includes(name) && !path.includes(name)) console.log("importer:", path, "->", imported.original);
    }
  }
  for (const hit of hits.slice(0, 3)) {
    console.log(importChain(hit).map((path) => `${path} (${output.inputs[path]?.bytesInOutput ?? 0})`).join("\n  ") + "\n");
  }
}
