import { Glob, plugin } from "bun";
import { beforeEach } from "bun:test";
import path from "node:path";

const GLOB_CALL = /import\.meta\.glob\(\s*"([^"]+)"\s*\)/g;

const firstFile = Bun.main;
beforeEach(() => {
  if (Bun.main === firstFile) return;
  process.stderr.write(
    "\nThese test files share one process, so their module mocks leak into each other and the results are wrong.\nRun `pnpm test`, or `bun test --isolate <paths>` for some files.\n",
  );
  process.exit(1);
});

plugin({
  name: "convex-test-bun",
  setup(build) {
    build.onLoad(
      { filter: /node_modules[\\/]@convex-dev[\\/][^\\/]+[\\/]src[\\/]test\.ts$/ },
      async ({ path: file }) => {
        const dir = path.dirname(file);
        const source = await Bun.file(file).text();
        const contents = source.replace(GLOB_CALL, (_, pattern: string) => {
          const entries = Array.from(
            new Glob(pattern.replace(/^\.\//, "")).scanSync(dir),
            (match) =>
              `${JSON.stringify(`./${match.replaceAll("\\", "/")}`)}: () => import(${JSON.stringify(path.join(dir, match))})`,
          );
          return `({${entries.join(",")}})`;
        });
        return { contents, loader: "ts" };
      },
    );
  },
});
