import { originHints } from "@vvedantb/config";

// Keep Clerk JS and both preconnects in the first HTML response. ClerkProvider
// loads the optional UI on demand, so the HTML must not eagerly fetch it either.
export function authHints() {
  const hints = originHints();
  return {
    ...hints,
    transformIndexHtml() {
      return hints.transformIndexHtml().filter(
        (tag) => !("data-clerk-ui-script" in tag.attrs),
      );
    },
  };
}
