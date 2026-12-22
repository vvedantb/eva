import { ShellTiming } from "./ShellTiming";
import type { ReactNode } from "react";
import { AuthGate } from "@/lib/components/ClientProvider";
import { AveLauncherProvider } from "@/lib/components/ave/AveLauncherProvider";
import { FollowOverlay } from "@/lib/components/FollowOverlay";
import { LiveCursors } from "@/lib/components/LiveCursors";
import { Sidebar } from "@/lib/components/Sidebar";
import { SpotlightSearch } from "@/lib/components/SpotlightSearch";
import { NewWorkDialog } from "@/lib/components/new-work/NewWorkDialog";
import { NotificationToastStream } from "@/lib/components/NotificationToastStream";
import { UpdateAvailableToast } from "@/lib/components/UpdateAvailableToast";
import { ConnectionStatusToast } from "@/lib/components/ConnectionStatusToast";
import { FollowProvider } from "@/lib/contexts/FollowContext";
import { UserCardLocation } from "@/lib/components/UserCardLocation";
import { UserCardFooterContext, type UserProfile } from "@eva/shared/userCardFooter";
import type { Id } from "@eva/backend";
import { SidebarProvider } from "@/lib/contexts/SidebarContext";
import { PageTitleProvider } from "@/lib/contexts/PageTitleContext";
import { SearchProvider } from "@/lib/contexts/SearchContext";
import { ShortcutsProvider } from "@/lib/hotkeys/ShortcutsContext";
import { ShortcutsCheatsheet } from "@/lib/hotkeys/ShortcutsCheatsheet";

function renderUserCardLocation(userId: Id<"users">, user: UserProfile) {
  return <UserCardLocation userId={userId} user={user} />;
}

export function AppShellChrome({
  children,
  embedded,
}: {
  children: ReactNode;
  embedded: boolean;
}) {
  return (
    <AuthGate>
      <ShellTiming />
      <div className="relative min-h-dvh bg-app-shell">
        <SidebarProvider>
          <PageTitleProvider>
            <ShortcutsProvider>
              <SearchProvider>
                <FollowProvider>
                  <UserCardFooterContext value={embedded ? null : renderUserCardLocation}>
                    <AveLauncherProvider enabled={!embedded}>
                      {embedded ? children : <Sidebar>{children}</Sidebar>}
                    </AveLauncherProvider>
                  </UserCardFooterContext>
                  {embedded ? null : (
                    <>
                      <SpotlightSearch />
                      <NewWorkDialog />
                      <ShortcutsCheatsheet />
                      <FollowOverlay />
                      <LiveCursors />
                      <NotificationToastStream />
                      <UpdateAvailableToast />
                      <ConnectionStatusToast />
                    </>
                  )}
                </FollowProvider>
              </SearchProvider>
            </ShortcutsProvider>
          </PageTitleProvider>
        </SidebarProvider>
      </div>
    </AuthGate>
  );
}
