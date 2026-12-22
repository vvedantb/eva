import { useState, type ReactNode } from "react";
import { useClerk, useUser } from "@clerk/react";
import { Link } from "@tanstack/react-router";
import {
  IconCircleHalf,
  IconLogout,
  IconMoon,
  IconSettings,
  IconSun,
  IconUserCog,
} from "@tabler/icons-react";
import { USER_SETTINGS_HREF } from "@/lib/components/sidebar/globalSettingsNav";
import { useThemeContext } from "@/lib/contexts/useThemeContext";
import { InitialsAvatar } from "@eva/shared/user-initials";
import {
  ConfirmSkipHint,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  Sidebar,
  SignOutDialog,
  nextThemeInCycle,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";

type NextTheme = ReturnType<typeof nextThemeInCycle>;

const THEME_ITEM = {
  light: { label: "Light mode", Icon: IconSun },
  neutral: { label: "Neutral mode", Icon: IconCircleHalf },
  dark: { label: "Dark mode", Icon: IconMoon },
} satisfies Record<NextTheme, { label: string; Icon: typeof IconSun }>;

type SignOutState = "idle" | "confirming" | "pending";

/** The rail's account menu, built from the `Sidebar.Account*` parts so it can show our own avatar. */
export function RailAccountMenu({
  theme,
  onThemeChange,
  signOutDescription,
  itemIconSize,
  onNavigate,
  children,
}: {
  theme: string | undefined;
  onThemeChange: (theme: NextTheme) => void;
  signOutDescription: string;
  itemIconSize: number;
  onNavigate?: () => void;
  children?: ReactNode;
}) {
  const { user } = useUser();
  const { openUserProfile, signOut } = useClerk();
  const { customTheme } = useThemeContext();
  const { request } = useRequestConfirm();
  const [signOutState, setSignOutState] = useState<SignOutState>("idle");
  if (!user) return null;

  const email = user.primaryEmailAddress?.emailAddress;
  const name = user.fullName ?? email ?? "Account";
  const avatarUser = {
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: user.fullName,
    email,
    accentColor: customTheme.accentColor,
  };
  const nextTheme = nextThemeInCycle(theme);
  const { label: themeLabel, Icon: ThemeIcon } = THEME_ITEM[nextTheme];

  const handleSignOut = () => {
    setSignOutState("pending");
    return signOut().catch(() => setSignOutState("idle"));
  };

  return (
    <>
      <Sidebar.AccountMenu>
        <Sidebar.AccountTrigger userName={name}>
          <InitialsAvatar user={avatarUser} size="md" />
        </Sidebar.AccountTrigger>
        <Sidebar.AccountContent>
          <DropdownMenuLabel className="flex items-center gap-2 font-normal normal-case tracking-normal">
            <InitialsAvatar user={avatarUser} size="chat" />
            <span
              data-pii
              className="truncate text-sm font-medium text-foreground"
            >
              {name}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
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
          <DropdownMenuItem onSelect={() => onThemeChange(nextTheme)}>
            <ThemeIcon size={itemIconSize} />
            {themeLabel}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            title={skipConfirmTitle("Sign out")}
            onSelect={() =>
              request(
                () => setSignOutState("confirming"),
                () => void signOut().catch(() => undefined),
              )
            }
          >
            <IconLogout size={itemIconSize} />
            Sign out
            <ConfirmSkipHint />
          </DropdownMenuItem>
        </Sidebar.AccountContent>
      </Sidebar.AccountMenu>
      <SignOutDialog
        open={signOutState !== "idle"}
        onOpenChange={(open) => setSignOutState(open ? "confirming" : "idle")}
        pending={signOutState === "pending"}
        onConfirm={handleSignOut}
        description={signOutDescription}
      />
    </>
  );
}
