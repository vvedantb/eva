import { registerHooks } from "node:module";

/**
 * Lets `node --test` import app source: resolves `@/` and extensionless paths,
 * and swaps the named native modules for the given source.
 */
export function stubModules(stubs) {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in stubs) {
        return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
      }
      if (specifier.startsWith("@/")) {
        return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
      }
      if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      return nextResolve(specifier, context);
    },
  });
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_evalucom";
  process.env.EXPO_PUBLIC_CONVEX_URL = "https://evalucom.convex.cloud";
  process.env.EXPO_PUBLIC_WEB_URL = "https://evalucom.example/";
}
