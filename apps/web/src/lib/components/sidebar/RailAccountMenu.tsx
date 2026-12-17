import type { ReactNode } from "react";
import { useClerk, useUser } from "@clerk/react";
import { IconUserCog } from "@tabler/icons-react";
import {
  DropdownMenuItem,
  SidebarAccountMenu,
  nextThemeInCycle,
} from "@vvedantb/ui";

/**
 * The rail's account button and menu. The package `ClerkSidebarAccountMenu`
 * passes the Clerk profile photo to the avatar; this passes none, so the
 * button shows the initials disc.
 */
export function RailAccountMenu({
  theme,
  onThemeChange,
  signOutDescription,
  itemIconSize,
  children,
}: {
  theme: string | undefined;
  onThemeChange: (theme: ReturnType<typeof nextThemeInCycle>) => void;
  signOutDescription: string;
  itemIconSize: number;
  children?: ReactNode;
}) {
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  if (!user) return null;

  return (
    <SidebarAccountMenu
      name={
        user.fullName ?? user.primaryEmailAddress?.emailAddress ?? "Account"
      }
      itemIconSize={itemIconSize}
      themeToggle={{
        theme,
        onToggle: () => onThemeChange(nextThemeInCycle(theme)),
      }}
      signOut={{
        onSignOut: () => signOut(),
        description: signOutDescription,
      }}
    >
      <DropdownMenuItem onSelect={() => void openUserProfile()}>
        <IconUserCog size={itemIconSize} />
        Manage account
      </DropdownMenuItem>
      {children}
    </SidebarAccountMenu>
  );
}
