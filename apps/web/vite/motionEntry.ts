import type { Plugin } from "vite";

/**
 * Motion 15's `motion/react` entry defeats code splitting: the lazy animation
 * features (drag, layout projection) land in the initial bundle. Its underlying
 * `framer-motion` entry has the same exports the app uses and splits correctly.
 * Build only, because dev pre-bundles `motion/react` and has no size budget.
 */
export function motionEntry(): Plugin {
  return {
    name: "motion-entry",
    apply: "build",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (source !== "motion/react") return null;
      const facade = await this.resolve(source, importer, {
        ...options,
        skipSelf: true,
      });
      // Resolved from the facade: only `motion` depends on framer-motion.
      return facade && this.resolve("framer-motion", facade.id, options);
    },
  };
}
