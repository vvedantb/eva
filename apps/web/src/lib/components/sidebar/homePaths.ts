const HOME_ROOTS = [
  "/home",
  "/teams",
  "/artifacts",
  "/whats-new",
  "/feedback",
  "/changelog",
] as const;

export function isHomePath(pathname: string): boolean {
  return HOME_ROOTS.some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}

export function isGlobalSettingsPath(pathname: string): boolean {
  return pathname === "/settings" || pathname.startsWith("/settings/");
}
