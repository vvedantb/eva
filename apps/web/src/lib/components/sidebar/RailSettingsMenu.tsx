import { Link } from "@tanstack/react-router";
import { SettingsIcon, Sidebar } from "@vvedantb/ui";

export function RailSettingsMenu({
  href,
  active,
  onNavigate,
}: {
  href: string;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Sidebar.RailItem asChild label="App settings" active={active}>
      <Link to={href} onClick={onNavigate}>
        <SettingsIcon size={22} variant="turn" className="shrink-0" />
      </Link>
    </Sidebar.RailItem>
  );
}
