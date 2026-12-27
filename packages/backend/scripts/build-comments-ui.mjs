import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { stat } from "node:fs/promises";
import { createRequire } from "module";
import { dirname, extname, join, resolve } from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { gzipSync } from "zlib";

const backendRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = join(backendRoot, "../../apps/web");
const entry = join(webRoot, "src/previewCommentsEmbed/main.tsx");
const portalTarget = join(webRoot, "src/previewCommentsEmbed/radixPortal.ts");
const outputRoot = process.env.EVA_BENCH_BUILD_DIR || backendRoot;
const outJs = join(outputRoot, "preview-annotation-src/.build/comments-ui.js");
const outTs = join(outputRoot, "convex/_sandbox_runtime/previewCommentsUi.generated.ts");

const cacheFile = join(dirname(outJs), "comments-ui.inputs");
const root = resolve(backendRoot, "../..");
const self = fileURLToPath(import.meta.url);

async function fingerprint(paths, startedAt) {
  const hash = createHash("sha256").update(process.version).update(backendRoot);
  const files = await Promise.all(paths.map(path => stat(path)));
  for (const [index, info] of files.entries()) {
    if (startedAt && Math.max(info.mtimeMs, info.ctimeMs) >= startedAt && paths[index] !== outJs && paths[index] !== outTs) return;
    hash.update(JSON.stringify([paths[index], info.size, info.mtimeMs, info.ctimeMs]));
  }
  return hash.digest("hex");
}

async function unchanged() {
  try {
    const [digest, ...paths] = readFileSync(cacheFile, "utf8").split("\n");
    return paths.includes(outJs) && paths.includes(outTs) && paths.includes(self) && await fingerprint(paths) === digest;
  } catch {
    return false;
  }
}

const startedAt = Date.now();
if (process.argv.length === 2 && await unchanged()) {
  console.log("comments-ui: unchanged");
  process.exit(0);
}

const esbuild = await import("esbuild");
const dependencies = new Set([
  self, entry, portalTarget, join(root, "pnpm-lock.yaml"), join(root, "package.json"),
  join(backendRoot, "package.json"), join(root, "packages/shared/package.json"),
  join(webRoot, "package.json"), join(webRoot, "tsconfig.json"), join(webRoot, "src/globals.css"),
  join(webRoot, "tailwind.config.js"),
]);
for (const relative of ["node_modules/.modules.yaml", "node_modules/.pnpm/lock.yaml", "tsconfig.json", "packages/shared/tsconfig.json"]) {
  const path = join(root, relative);
  if (existsSync(path)) dependencies.add(path);
}
const fromVite = createRequire(createRequire(join(webRoot, "package.json")).resolve("@tailwindcss/vite"));
const fromNode = createRequire(fromVite.resolve("@tailwindcss/node"));
const tailwind = Promise.all([
  import(pathToFileURL(fromVite.resolve("@tailwindcss/node"))),
  import(pathToFileURL(fromNode.resolve("@tailwindcss/oxide"))),
]);
const fromKit = createRequire(createRequire(join(webRoot, "package.json")).resolve("@vvedantb/ui"));

const BANNED = ["@tanstack/react-router", "@clerk/", "shiki", "mermaid", "katex", "streamdown", "@pierre/diffs"];
const MAX_GZIP_KIB = 340;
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

const radixOutsidePress = {
  name: "radix-outside-press",
  setup(build) {
    build.onLoad({ filter: /@radix-ui[\\/]react-dismissable-layer[\\/]dist[\\/]index\.mjs$/ }, (args) => {
      const source = readFileSync(args.path, "utf8");
      if (!source.includes('ownerDocument.addEventListener("pointerdown"')) {
        throw new Error("@radix-ui/react-dismissable-layer changed: its menus would not close on a press in the drawer (see isolatePreviewOverlays)");
      }
      return {
        loader: "js",
        resolveDir: dirname(args.path),
        contents: source.replace(/ownerDocument\.(add|remove)EventListener\(/g, "ownerDocument.documentElement.$1EventListener("),
      };
    });
  },
};

const radixEscape = {
  name: "radix-escape",
  setup(build) {
    build.onLoad({ filter: /@radix-ui[\\/]react-use-escape-keydown[\\/]dist[\\/]index\.mjs$/ }, (args) => {
      const source = readFileSync(args.path, "utf8");
      if (!source.includes('ownerDocument.addEventListener("keydown"')) {
        throw new Error("@radix-ui/react-use-escape-keydown changed: Escape would not close menus in the drawer (see scopeEscape)");
      }
      return {
        loader: "js",
        resolveDir: dirname(args.path),
        contents:
          `import { embedKeyTarget as __evaKeyTarget } from ${JSON.stringify(portalTarget)};\n` +
          source.replace(/ownerDocument\.(add|remove)EventListener\(/g, "__evaKeyTarget().$1EventListener("),
      };
    });
  },
};

const staticMotion = {
  name: "static-motion-features",
  setup(build) {
    build.onLoad({ filter: /@vvedantb[\\/]ui[\\/]dist[\\/]src[\\/]motion[\\/]lazy-features\.js$/ }, (args) => ({
      loader: "js",
      resolveDir: dirname(args.path),
      contents:
        'import { domAnimation, domMax } from "motion/react";\n' +
        "export const loadDomAnimation = () => Promise.resolve(domAnimation);\n" +
        "export const loadDomMax = () => Promise.resolve(domMax);\n",
    }));
  },
};

const externalKitChunks = {
  name: "external-kit-chunks",
  setup(build) {
    build.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === "dynamic-import" && args.importer.replaceAll("\\", "/").includes("/@vvedantb/ui/dist/")) {
        return { path: args.path, external: true };
      }
    });
  },
};

const DEDUPE = ["react", "react-dom", "convex", "convex-helpers", "sonner", "@vvedantb/ui", "motion"];
const PURE = /\/packages\/(backend|shared)\/|\/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?(ai|@ai-sdk\/[\w-]+|zod)\//;

const appResolution = {
  name: "app-resolution",
  setup(build) {
    const cache = new Map();
    const filter = new RegExp("^(" + [...DEDUPE, "@eva/(backend|shared)", "ai", "@ai-sdk/[^/]+", "zod"].join("|") + ")(/|$)|^\\.\\.?/");
    build.onResolve({ filter }, async args => {
      if (args.pluginData === "app-resolution" || args.namespace !== "file") return;
      if (args.path.startsWith(".") && !PURE.test(args.importer.replaceAll("\\", "/"))) return;
      const deduped = DEDUPE.some(name => args.path === name || args.path.startsWith(name + "/"));
      const key = args.kind + ":" + args.path;
      const pending = (deduped && cache.get(key)) || build.resolve(args.path, {
        kind: args.kind,
        importer: args.importer,
        resolveDir: deduped ? webRoot : args.resolveDir,
        pluginData: "app-resolution",
      });
      if (deduped) cache.set(key, pending);
      const resolved = await pending;
      if (resolved.errors.length) return;
      if (PURE.test(resolved.path.replaceAll("\\", "/"))) return { ...resolved, sideEffects: false };
      if (deduped) return resolved;
    });
  },
};

const ICON_BARRELS = /^(@tabler\/icons-react|@vvedantb\/ui\/icons)$|\/icons\/set\/index\.js$/;
const IMPORT = /import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g;

function barrelExports(path, found = new Map()) {
  dependencies.add(path);
  for (const [, specifiers, from] of readFileSync(path, "utf8")
    .matchAll(/^export (?:\{([^}]+)\}|\*) from ["'](\.[^"']+)["']/gm)) {
    const target = join(dirname(path), from);
    if (!specifiers) {
      barrelExports(target, found);
      continue;
    }
    for (const specifier of specifiers.split(",")) {
      const [local, name = local] = specifier.trim().split(/\s+as\s+/);
      if (local) found.set(name, `export { ${specifier.trim()} } from ${JSON.stringify(target)};`);
    }
  }
  return found;
}

const namedIcons = {
  name: "named-icons",
  setup(build) {
    const barrels = new Map();
    build.onResolve({ filter: ICON_BARRELS }, async args => {
      if (args.pluginData === "icons" || args.namespace !== "file" || !args.importer) return;
      const text = readFileSync(args.importer, "utf8");
      const imports = [...text.matchAll(IMPORT)].filter(match => match[2] === args.path);
      if (!imports.length || imports.length !== text.split(args.path).length - 1) return;
      const names = [...new Set(imports.flatMap(match => match[1].split(",")
        .map(item => item.trim().split(/\s+/)[0]).filter(name => name && name !== "type")))].toSorted();
      const barrel = await build.resolve(args.path, { importer: args.importer, resolveDir: args.resolveDir, kind: args.kind, pluginData: "icons" });
      if (barrel.errors.length || !/\.m?js$/.test(barrel.path)) return;
      if (!barrels.has(barrel.path)) barrels.set(barrel.path, barrelExports(barrel.path));
      const lines = barrels.get(barrel.path);
      if (!names.length || !names.every(name => lines.has(name))) return;
      return {
        path: barrel.path + ":" + names.join(","),
        namespace: "icons",
        sideEffects: false,
        pluginData: {
          contents: [...new Set(names.map(name => lines.get(name)))].join("\n"),
          resolveDir: dirname(barrel.path),
        },
      };
    });
    build.onLoad({ filter: /.*/, namespace: "icons" }, args => args.pluginData);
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

const optionalPackages = [
  "react-day-picker", "date-fns", "media-chrome", "ai", "zod", "@modelcontextprotocol/sdk",
  ...BANNED.map(name => name.endsWith("/") ? name + "*" : name),
];

function bundle(external, plugins = []) {
  return esbuild.build({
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
    external: ["fs", ...external],
    jsx: "automatic",
    tsconfig: join(webRoot, "tsconfig.json"),
    define: {
      "process.env.NODE_ENV": '"production"',
      "import.meta.env.DEV": "false",
      "import.meta.env.PROD": "true",
      "import.meta.env.MODE": '"production"',
    },
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".woff2": "empty" },
    plugins: [...plugins, embedCss, radixPortal, radixOutsidePress, radixEscape, staticMotion, namedIcons, appResolution],
    logLevel: "warning",
  });
}

const globals = readFileSync(join(webRoot, "src/globals.css"), "utf8");
async function compileCss(cssImports) {
  const [{ compile }] = await tailwind;
  const cssInput = [
    globals
      .replace('@import "tailwindcss";', '@import "tailwindcss" source(none);')
      .replace(/^@source .*$/gm, ""),
    `@import ${JSON.stringify(fromKit.resolve("sonner/dist/styles.css").replaceAll("\\", "/"))};`,
    ...cssImports.map((path) => `@import ${JSON.stringify(join(webRoot, path).replaceAll("\\", "/"))};`),
  ].join("\n");

  return compile(cssInput, {
    base: join(webRoot, "src"),
    onDependency: path => dependencies.add(path),
  });
}

const [fast, baseCompiler] = await Promise.all([bundle(optionalPackages, [externalKitChunks]), compileCss([])]);
const needsFullGraph = Object.values(fast.metafile.outputs).some(output =>
  output.imports.some(item => item.external && item.path !== "fs"),
);
const result = needsFullGraph ? await bundle([]) : fast;
if (process.env.EVA_BENCH_BUILD_DIR) {
  console.log("comments-ui: inputs", Object.keys(result.metafile.inputs).length);
}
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

const [{ optimize }, { Scanner }] = await tailwind;
const compiler = cssImports.length ? await compileCss(cssImports) : baseCompiler;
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

const gzipKib = gzipSync(js).length / 1024;
console.log(
  `comments-ui: ${(js.length / 1024).toFixed(0)} KiB, ${gzipKib.toFixed(0)} KiB gzip (css ${(css.length / 1024).toFixed(0)} KiB), ${inputs.length} modules`,
);
if (gzipKib > MAX_GZIP_KIB) {
  console.error(`comments-ui is over its ${MAX_GZIP_KIB} KiB gzip budget. Largest packages (KiB before gzip):`);
  const byPackage = new Map();
  for (const [path, input] of Object.entries(output.inputs)) {
    const name = path.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/)?.[1] ?? path.split("/").slice(0, 4).join("/");
    byPackage.set(name, (byPackage.get(name) ?? 0) + input.bytesInOutput);
  }
  for (const [name, bytes] of [...byPackage].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
    console.error(`  ${name}: ${(bytes / 1024).toFixed(0)}`);
  }
  if (needsFullGraph) {
    console.error(`An optional package (${optionalPackages.slice(0, 6).join(", ")}…) is in use, so the build bundled the full graph.`);
  }
  process.exit(1);
}

mkdirSync(dirname(outJs), { recursive: true });
writeFileSync(outJs, js);
writeFileSync(
  outTs,
  "// Generated by packages/backend/scripts/build-comments-ui.mjs. Do not edit.\n" +
    `export const PREVIEW_COMMENTS_UI_SCRIPT = ${JSON.stringify(js)};\n`,
);

for (const path of Object.keys(result.metafile.inputs)) {
  if (!path.includes(":")) dependencies.add(resolve(webRoot, path));
}
const paths = [...dependencies, outJs, outTs];
const digest = await fingerprint(paths, startedAt);
if (digest) writeFileSync(cacheFile, [digest, ...paths].join("\n"));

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
