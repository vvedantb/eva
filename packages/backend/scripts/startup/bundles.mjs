import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export const bundleLimits = {
  "bundle.appGzipKiB": 510,
  "bundle.handoffGzipKiB": 200,
  "bundle.allJsKiB": 20000,
};

export function measureBundles(dir) {
  function initial(entry) {
    const html = readFileSync(join(dir, entry), "utf8");
    const paths = new Set(Array.from(html.matchAll(/(?:src|href)="\/?(assets\/[\w.-]+\.(?:js|css))(?:\?[^"]*)?"/g), match => match[1]));
    if (![...paths].some(path => path.endsWith(".js"))) throw new Error("No scripts for " + entry);
    let bytes = 0;
    for (const path of paths) bytes += gzipSync(readFileSync(join(dir, path))).length;
    return bytes / 1024;
  }
  const assets = join(dir, "assets");
  const js = readdirSync(assets).filter(path => path.endsWith(".js"));
  return {
    "bundle.appGzipKiB": initial("index.html"),
    "bundle.handoffGzipKiB": initial("preview-auth.html"),
    "bundle.allJsKiB": js.reduce((sum, path) => sum + statSync(join(assets, path)).size, 0) / 1024,
  };
}
