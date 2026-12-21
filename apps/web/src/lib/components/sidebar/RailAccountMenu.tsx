import type { ReactNode } from "react";
import { useClerk, useUser } from "@clerk/react";
import { Link } from "@tanstack/react-router";
import { IconSettings, IconUserCog } from "@tabler/icons-react";
import { USER_SETTINGS_HREF } from "@/lib/components/sidebar/globalSettingsNav";
import {
  DropdownMenuItem,
  SidebarAccountMenu,
  nextThemeInCycle,
} from "@vvedantb/ui";

export function RailAccountMenu({
  theme,
  onThemeChange,
  signOutDescription,
  itemIconSize,
  onNavigate,
  children,
}: {
  theme: string | undefined;
  onThemeChange: (theme: ReturnType<typeof nextThemeInCycle>) => void;
  signOutDescription: string;
  itemIconSize: number;
  onNavigate?: () => void;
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
      <DropdownMenuItem asChild>
        <Link to={USER_SETTINGS_HREF} onClick={onNavigate}>
          <IconSettings size={itemIconSize} />
          Settings
        </Link>
      </DropdownMenuItem>
      {children}
    </SidebarAccountMenu>
  );
}
