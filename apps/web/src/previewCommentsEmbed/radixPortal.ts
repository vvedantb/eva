let target: HTMLElement | null = null;

/** Where Radix popups (tooltips, menus, dialogs) mount: the embed's shadow root. */
export function setEmbedPortalTarget(element: HTMLElement): void {
  target = element;
}

/**
 * The build patches `@radix-ui/react-portal` to call this for its default
 * container, since the kit offers no portal container setting.
 */
export function embedPortalTarget(): HTMLElement {
  return target ?? document.body;
}
