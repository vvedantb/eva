import { createContext, use, type ReactNode } from "react";

const PortalTargetContext = createContext<HTMLElement | null>(null);

/**
 * Where this tree's own `createPortal` popups mount. Eva leaves it unset, so
 * they mount on `document.body`; the direct-link comments bundle sets its
 * shadow root's container, so popups keep its styles and stay out of the page.
 */
export function PortalTargetProvider({
  target,
  children,
}: {
  target: HTMLElement;
  children: ReactNode;
}) {
  return <PortalTargetContext value={target}>{children}</PortalTargetContext>;
}

/** The element to portal popups into: the provider's target, else `document.body`. */
export function usePortalTarget(): HTMLElement {
  return use(PortalTargetContext) ?? document.body;
}
