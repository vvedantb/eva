import { SHELL_COLOR } from "@/lib/utils/evaMark";

/**
 * Ref callback for the landing page root. While the marketing page is mounted it
 * flags `<html data-landing>`, so `globals.css` can scope root-level rules
 * (smooth anchor scroll, overscroll) to it, and forces the dark theme class.
 * The signed-out page has no theme provider, so this is what keeps it dark. It
 * only touches the DOM: the saved theme preference stays as it was.
 *
 * Not `html:has(#top)`: a `:has()` on the root makes Chrome re-check the whole
 * document whenever nodes are removed, which made every React commit in a long
 * session cost O(DOM size). An attribute selector is only re-checked when the
 * attribute itself changes.
 */
export function markLandingRoot(element: HTMLElement | null) {
  if (!element) return;
  const root = element.ownerDocument.documentElement;
  const themeColor = element.ownerDocument.querySelector(
    'meta[name="theme-color"]',
  );
  const previousColor = themeColor?.getAttribute("content");
  const hadDark = root.classList.contains("dark");
  const replaced = ["light", "neutral"].filter((name) =>
    root.classList.contains(name),
  );

  root.setAttribute("data-landing", "");
  root.classList.remove(...replaced);
  root.classList.add("dark");
  themeColor?.setAttribute("content", SHELL_COLOR.dark);

  return () => {
    root.removeAttribute("data-landing");
    if (!hadDark) root.classList.remove("dark");
    root.classList.add(...replaced);
    if (previousColor) themeColor?.setAttribute("content", previousColor);
  };
}
