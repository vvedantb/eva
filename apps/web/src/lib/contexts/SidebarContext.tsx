import { createContext, useContext, useState, type ReactNode } from "react";
import { useLocalStorage, useSessionStorage } from "usehooks-ts";
import { popInShellPanelNextFrame, popOutShellPanel } from "@vvedantb/ui";

const COLLAPSED_KEY = "eva-sidebar-collapsed";
const SESSIONS_NAV_MODE_KEY = "eva-sessions-nav-mode";

export type SessionsNavMode = "global" | "repo";

interface SidebarContextType {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  sessionsNavMode: SessionsNavMode;
  setSessionsNavMode: (mode: SessionsNavMode) => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsedState] = useLocalStorage(COLLAPSED_KEY, false);
  const [sessionsNavMode, setSessionsNavMode] =
    useSessionStorage<SessionsNavMode>(SESSIONS_NAV_MODE_KEY, "repo");
  const [mobileOpen, setMobileOpen] = useState(false);

  const setCollapsed = (value: boolean) => {
    if (value) {
      popOutShellPanel(() => setCollapsedState(true));
      return;
    }
    setCollapsedState(false);
    popInShellPanelNextFrame();
  };

  return (
    <SidebarContext.Provider
      value={{
        collapsed,
        setCollapsed,
        mobileOpen,
        setMobileOpen,
        sessionsNavMode,
        setSessionsNavMode,
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
}
