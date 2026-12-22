import { createContext, use, type ReactNode } from "react";

const PortalTargetContext = createContext<HTMLElement | null>(null);

export function PortalTargetProvider({
  target,
  children,
}: {
  target: HTMLElement;
  children: ReactNode;
}) {
  return <PortalTargetContext value={target}>{children}</PortalTargetContext>;
}

export function usePortalTarget(): HTMLElement {
  return use(PortalTargetContext) ?? document.body;
}
