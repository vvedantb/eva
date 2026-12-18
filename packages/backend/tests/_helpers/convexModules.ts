import { fileURLToPath } from "node:url";
import { Glob } from "bun";

const CONVEX_DIR = fileURLToPath(new URL("../../convex/", import.meta.url));

export const modules: Record<string, () => Promise<object>> =
  Object.fromEntries(
    Array.from(new Glob("**/*.ts").scanSync(CONVEX_DIR), (file) => [
      `../convex/${file.replaceAll("\\", "/")}`,
      () => import(`${CONVEX_DIR}${file}`),
    ]),
  );
