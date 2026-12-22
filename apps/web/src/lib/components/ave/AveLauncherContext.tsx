import { createContext, useContext } from "react";

export interface AveLauncherContextValue {
  isOpen: boolean;
  isHidden: boolean;
  toggle: () => void;
}

const AveLauncherContext = createContext<AveLauncherContextValue | undefined>(
  undefined,
);

export const AveLauncherProviderContext = AveLauncherContext.Provider;

export function useAveLauncher(): AveLauncherContextValue {
  const context = useContext(AveLauncherContext);
  if (context === undefined) {
    throw new Error("useAveLauncher must be used within an AveLauncherProvider");
  }
  return context;
}
