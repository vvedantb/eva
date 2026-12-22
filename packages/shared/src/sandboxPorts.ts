export const DEFAULT_PREVIEW_PORT = 3000;

export const DESKTOP_PORT = 6080;

export const EDITOR_PORT = 8080;

export function previewProxyPort(port: number): number {
  return port === DESKTOP_PORT || port === EDITOR_PORT
    ? port
    : DEFAULT_PREVIEW_PORT;
}
