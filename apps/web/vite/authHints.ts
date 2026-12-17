import type { originHints } from "@vvedantb/config";

export function authHints(hints: ReturnType<typeof originHints>) {
  return {
    ...hints,
    transformIndexHtml() {
      return hints.transformIndexHtml().filter(
        (tag) => !("data-clerk-ui-script" in tag.attrs),
      );
    },
  };
}
