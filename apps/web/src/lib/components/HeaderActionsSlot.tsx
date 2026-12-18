import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

type RegisterHeaderActionsElement = (element: HTMLDivElement) => () => void;

const HeaderActionsElementContext = createContext<HTMLDivElement | null>(null);
const RegisterHeaderActionsElementContext =
  createContext<RegisterHeaderActionsElement | null>(null);

export function HeaderActionsSlotProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const register = (next: HTMLDivElement) => {
    setElement(next);
    return () => setElement((current) => (current === next ? null : current));
  };
  return (
    <RegisterHeaderActionsElementContext value={register}>
      <HeaderActionsElementContext value={element}>
        {children}
      </HeaderActionsElementContext>
    </RegisterHeaderActionsElementContext>
  );
}

export function useHeaderActionsElement(): HTMLDivElement | null {
  return useContext(HeaderActionsElementContext);
}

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
