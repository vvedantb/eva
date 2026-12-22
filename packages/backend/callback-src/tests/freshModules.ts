import { dirname } from "node:path";

const CALLBACK_SRC = dirname(import.meta.dir);

export function freshModules(): void {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(CALLBACK_SRC) && !key.startsWith(import.meta.dir)) {
      delete require.cache[key];
    }
  }
}
