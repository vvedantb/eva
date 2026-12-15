import { createContext, useContext, useState, type ReactNode } from "react";

type SetHeaderActionsElement = (element: HTMLDivElement | null) => void;

const HeaderActionsElementContext = createContext<HTMLDivElement | null>(null);
const SetHeaderActionsElementContext =
  createContext<SetHeaderActionsElement | null>(null);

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
    <SetHeaderActionsElementContext value={setElement}>
      <HeaderActionsElementContext value={element}>
        {children}
      </HeaderActionsElementContext>
    </SetHeaderActionsElementContext>
  );
}

/** The header row's actions element, or null before it mounts. */
export function useHeaderActionsElement(): HTMLDivElement | null {
  return useContext(HeaderActionsElementContext);
}

/** Mount point in the header row for the page body's actions. */
export function HeaderActionsSlot() {
  const setElement = useContext(SetHeaderActionsElementContext);
  if (setElement === null) return null;
  return (
    <div
      ref={setElement}
      className="flex max-sm:min-w-0 shrink-0 items-center gap-1.5 sm:gap-2"
    />
  );
}
