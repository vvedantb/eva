import { previewElementPath } from "@eva/shared/previewComments";
import { PREVIEW_TEST_ID_ATTRIBUTES } from "@eva/shared/previewAnnotationPrompt";

function escapeCssIdent(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

const GENERATED_ID = /:r[0-9a-z]*:|«r[0-9a-z]*»|_r_[0-9a-z]*_|^radix-|^headlessui-|^mui-\d|^react-aria\d/;

function selectorSegment(node: Element, scope: ParentNode): string {
  const tag = node.localName;
  const id = node.id && !GENERATED_ID.test(node.id) ? "#" + escapeCssIdent(node.id) : "";
  if (id && scope.querySelectorAll(id).length === 1) return tag + id;
  for (const name of PREVIEW_TEST_ID_ATTRIBUTES) {
    const value = node.getAttribute(name);
    if (value && value.length <= 120) return tag + "[" + name + '="' + escapeCssIdent(value) + '"]';
  }
  let segment = tag;
  const classes = Array.from(node.classList).slice(0, 2);
  if (classes.length > 0) segment += "." + classes.map(escapeCssIdent).join(".");
  const parent = node.parentElement;
  if (parent) {
    let index = 0;
    let count = 0;
    for (const sibling of Array.from(parent.children)) {
      if (sibling.localName !== tag) continue;
      count += 1;
      if (sibling === node) index = count;
    }
    if (count > 1) segment += ":nth-of-type(" + index + ")";
  }
  return segment;
}

/**
 * Shortest readable selector that matches only `element` on the page; falls back to the full nth-of-type path.
 * Inside an open shadow root it is relative to that root, prefixed with the host's selector and `>>>`.
 */
export function generateSelector(element: Element): string {
  const root = element.getRootNode();
  const inner = selectorInRoot(element);
  return root instanceof ShadowRoot ? generateSelector(root.host) + " >>> " + inner : inner;
}

function selectorInRoot(element: Element): string {
  const root = element.getRootNode();
  const scope: ParentNode = root instanceof Document || root instanceof ShadowRoot ? root : document;
  const parts: string[] = [];
  for (let node: Element | null = element; node && node !== document.documentElement; node = node.parentElement) {
    parts.unshift(selectorSegment(node, scope));
    const selector = parts.join(" > ");
    try {
      const matches = scope.querySelectorAll(selector);
      if (matches.length === 1 && matches[0] === element) return selector;
    } catch {
      break;
    }
  }
  return previewElementPath(element);
}
