import {
  buildClerkJSScriptAttributes,
  clerkJSScriptUrl,
  clerkUIScriptUrl,
} from "@clerk/react/internal";
import type { Plugin } from "vite";

const PLACEHOLDER = "<!-- origin-hints -->";

function stringEnv(
  env: Record<string, string>,
  key: string,
): string | undefined {
  const value = env[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

function attributes(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([name, value]) => `${name}="${value}"`)
    .join(" ");
}

/**
 * Emits the Convex and Clerk resource hints from build-time env instead of
 * hardcoding them in `index.html`.
 *
 * Both hosts are per-deployment, so a checked-in literal goes stale the moment
 * a deployment moves — and a preconnect to an origin the page never contacts is
 * a wasted TLS handshake, not a no-op. Fonts stay hardcoded in `index.html`
 * because those origins are the same everywhere.
 *
 * It also starts the Clerk JS and Clerk UI scripts from the HTML. Without
 * them, `ClerkProvider` requests them one after the other, after the app
 * bundle runs. The Clerk loader reuses a tag with `data-clerk-js-script` or
 * `data-clerk-ui-script`, so each file still downloads once.
 */
export function originHints(): Plugin {
  let env: Record<string, string> = {};

  return {
    name: "eva-origin-hints",
    configResolved(config) {
      env = config.env;
    },
    transformIndexHtml(html) {
      if (!html.includes(PLACEHOLDER)) {
        throw new Error(
          `origin-hints: index.html is missing the "${PLACEHOLDER}" placeholder.`,
        );
      }

      const convexUrl = stringEnv(env, "VITE_CONVEX_URL");
      const publishableKey = stringEnv(env, "VITE_CLERK_PUBLISHABLE_KEY");
      const clerk =
        publishableKey === undefined ? undefined : { publishableKey };
      const clerkJsUrl = clerk && clerkJSScriptUrl(clerk);

      const origins = [
        convexUrl === undefined ? undefined : originOf(convexUrl),
        clerkJsUrl && originOf(clerkJsUrl),
      ].filter((origin): origin is string => origin !== undefined);

      const hints = origins.flatMap((origin) => [
        `<link rel="preconnect" href="${origin}" crossorigin />`,
        `<link rel="dns-prefetch" href="${origin}" />`,
      ]);

      const scripts = clerk
        ? [
            [clerkJSScriptUrl(clerk), "data-clerk-js-script"],
            [clerkUIScriptUrl(clerk), "data-clerk-ui-script"],
          ].map(
            ([src, marker]) =>
              `<script async crossorigin="anonymous" ${marker} ${attributes(
                buildClerkJSScriptAttributes(clerk),
              )} src="${src}"></script>`,
          )
        : [];

      return html.replace(PLACEHOLDER, [...hints, ...scripts].join("\n    "));
    },
  };
}
