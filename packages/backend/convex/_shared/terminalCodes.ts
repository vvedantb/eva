// eslint-disable-next-line no-control-regex
const TERMINAL_CODES = /\u001b\[[0-9;?]*[A-Za-z]/g;

export function withoutTerminalCodes(text: string): string {
  return text.replace(TERMINAL_CODES, "");
}
