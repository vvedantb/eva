import { Link, useLocation } from "@tanstack/react-router";
import { SettingsIcon, Sidebar } from "@vvedantb/ui";
import { GLOBAL_SETTINGS_NAV } from "@/lib/components/sidebar/globalSettingsNav";

const USER_SETTINGS_HREF = GLOBAL_SETTINGS_NAV[0].href;

export function RailSettingsMenu({
  href = USER_SETTINGS_HREF,
  active,
  onNavigate,
}: {
  href?: string;
  active: boolean;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const onTesting =
    import.meta.env.DEV &&
    (pathname === "/testing" || pathname.startsWith("/testing/"));
  return (
    <Sidebar.RailItem asChild label="Settings" active={active || onTesting}>
      <Link to={href} onClick={onNavigate}>
        <SettingsIcon size={22} variant="turn" className="shrink-0" />
      </Link>
    </Sidebar.RailItem>
  );
}
