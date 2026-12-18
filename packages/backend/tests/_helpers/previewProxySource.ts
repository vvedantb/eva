import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const previewProxySource = readFileSync(
  join(
    dirname(fileURLToPath(import.meta.url)),
    "../../convex/_sandbox_runtime/previewProxy.ts",
  ),
  "utf8",
);

export function extractFunctionSource(signature: string): string {
  const start = previewProxySource.indexOf(signature);
  if (start === -1) {
    throw new Error(`Could not find ${signature} in previewProxy.ts`);
  }
  let depth = 0;
  let seenBrace = false;
  for (let i = start; i < previewProxySource.length; i += 1) {
    const char = previewProxySource[i];
    if (char === "{") {
      depth += 1;
      seenBrace = true;
    } else if (char === "}") {
      depth -= 1;
      if (seenBrace && depth === 0) {
        return previewProxySource.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unbalanced braces extracting ${signature}`);
}
