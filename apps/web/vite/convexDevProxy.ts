import { loadEnv, type Plugin } from "vite";

const CONVEX_PATH = "/__convex";

export function convexDevProxy(): Plugin {
  return {
    name: "eva-convex-dev-proxy",
    config(_config, { mode }) {
      const target = loadEnv(mode, process.cwd(), "").VITE_CONVEX_URL;
      if (target === undefined || target === "") return undefined;
      let hostname: string;
      try {
        hostname = new URL(target).hostname;
      } catch {
        return undefined;
      }
      if (hostname !== "127.0.0.1" && hostname !== "localhost") {
        return undefined;
      }
      return {
        server: {
          proxy: {
            [CONVEX_PATH]: {
              target,
              ws: true,
              rewrite: (path: string) =>
                path.slice(CONVEX_PATH.length) || "/",
            },
          },
        },
      };
    },
  };
}
