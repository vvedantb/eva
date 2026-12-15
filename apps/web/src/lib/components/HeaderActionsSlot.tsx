import { createContext, useContext, useState, type ReactNode } from "react";

type HeaderActionsSlotValue = {
  element: HTMLDivElement | null;
  setElement: (element: HTMLDivElement | null) => void;
};

const HeaderActionsSlotContext = createContext<HeaderActionsSlotValue | null>(
  null,
);

/**
 * Lets a page body put its actions in the page header row
 * (`HeaderActionsSlot`) with `createPortal`.
 */
export function HeaderActionsSlotProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  return (
    <HeaderActionsSlotContext value={{ element, setElement }}>
      {children}
    </HeaderActionsSlotContext>
  );
}

/** The header row's actions element, or null before it mounts. */
export function useHeaderActionsElement(): HTMLDivElement | null {
  return useContext(HeaderActionsSlotContext)?.element ?? null;
}

/** Mount point in the header row for the page body's actions. */
export function HeaderActionsSlot() {
  const slot = useContext(HeaderActionsSlotContext);
  if (!slot) return null;
  return (
    <div
      ref={slot.setElement}
      className="flex max-sm:min-w-0 shrink-0 items-center gap-1.5 sm:gap-2"
    />
  );
}
