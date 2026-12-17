import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

type RegisterHeaderActionsElement = (element: HTMLDivElement) => () => void;

const HeaderActionsElementContext = createContext<HTMLDivElement | null>(null);
const RegisterHeaderActionsElementContext =
  createContext<RegisterHeaderActionsElement | null>(null);

/**
 * Lets a page body put its actions in the page header row
 * (`HeaderActionsSlot`) with `createPortal`. A slot that unmounts clears the
 * target only if it is still the current one, so an outgoing page that
 * overlaps an incoming one (tab transitions) does not null the new slot.
 */
export function HeaderActionsSlotProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const register = useCallback((next: HTMLDivElement) => {
    setElement(next);
    return () => setElement((current) => (current === next ? null : current));
  }, []);
  return (
    <RegisterHeaderActionsElementContext value={register}>
      <HeaderActionsElementContext value={element}>
        {children}
      </HeaderActionsElementContext>
    </RegisterHeaderActionsElementContext>
  );
}

/** The header row's actions element, or null before it mounts. */
export function useHeaderActionsElement(): HTMLDivElement | null {
  return useContext(HeaderActionsElementContext);
}

/** Mount point in the header row for the page body's actions. */
export function HeaderActionsSlot() {
  const register = useContext(RegisterHeaderActionsElementContext);
  if (register === null) return null;
  return (
    <div
      ref={register}
      className="flex max-sm:min-w-0 shrink-0 items-center gap-1.5 sm:gap-2"
    />
  );
}
