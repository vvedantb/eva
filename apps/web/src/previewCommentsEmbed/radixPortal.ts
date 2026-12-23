let target: HTMLElement | null = null;

export function setEmbedPortalTarget(element: HTMLElement): void {
  target = element;
}

/**
 * The build patches `@radix-ui/react-portal` to call this for its default
 * container, since the kit offers no portal container setting.
 * @public
 */
export function embedPortalTarget(): HTMLElement {
  return target ?? document.body;
}

/**
 * The build patches `@radix-ui/react-use-escape-keydown` to listen here: the
 * page script delivers Escape inside the shadow root only (`scopeEscape`).
 * @public
 */
export function embedKeyTarget(): Node {
  return embedPortalTarget().getRootNode();
}
