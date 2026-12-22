export function tmuxSessionName(ptyInstanceId: string | undefined): string {
  const source =
    ptyInstanceId !== undefined && ptyInstanceId.length > 0
      ? ptyInstanceId
      : "terminal";
  const safe = source.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return `eva_${safe}`;
}

export function defaultTerminalPtyId(ownerKey: string): string {
  return `${ownerKey}-terminal-default`;
}

export function previewConsoleSessionName(ownerKey: string): string {
  return tmuxSessionName(defaultTerminalPtyId(ownerKey));
}
