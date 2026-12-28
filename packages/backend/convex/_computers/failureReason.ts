import { redactSecrets } from "@eva/shared/redactSecrets";
import { withoutTerminalCodes } from "../_shared/terminalCodes";

const MAX_LINES = 3;
const MAX_LINE_LENGTH = 160;
const LINES_WITHOUT_AN_ERROR = 2;
const MIN_SECRET_LENGTH = 8;

const MARKER = /SEEDRUN-[A-Z]+:?[a-z0-9-]*/;
const SHELL_TRACE = /^\++ /;
const STACK_FRAME = /^at /;
const DATA_LINE = /^(Object|Validator|DETAIL|CONTEXT):/;
const ERROR_LINE =
  /✖|error|fail|denied|unauthori[sz]ed|forbidden|refused|time[ds]? ?out|killed|no space|not found|no such|cannot|can't|could not|unable|invalid|missing/i;

const DATA_VALUES: ReadonlyArray<readonly [RegExp, string]> = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, "***"],
  [/[A-Za-z0-9_|=+-]{40,}/g, "***"],
  [/\d[\d ]{5,}\d/g, "***"],
  [/: "[^"]*"/g, ': "***"'],
  [/\{.*$/, "…"],
];

function withoutSecrets(text: string, secretValues: readonly string[]): string {
  const known = secretValues.filter((value) => value.length >= MIN_SECRET_LENGTH);
  return redactSecrets(known.reduce((shown, value) => shown.replaceAll(value, "***"), text));
}

function withoutData(line: string): string {
  return DATA_VALUES.reduce((shown, [value, mask]) => shown.replace(value, mask), line);
}

function linesOf(output: string): string[] {
  const lines = output
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line && ![SHELL_TRACE, STACK_FRAME, DATA_LINE].some((kind) => kind.test(line)));
  return [...new Set(lines)];
}

/**
 * Why a command of a preparation failed, from the end of the preparation's log: the
 * last error lines that the command printed. Eva stores and shows this, so secrets
 * are masked, and also what can be a value from the app's data. Null when the command
 * printed nothing.
 */
export function failureReason(log: string, secretValues: readonly string[]): string | null {
  const steps = withoutSecrets(withoutTerminalCodes(log), secretValues).split(MARKER).map(linesOf);
  const lines = steps.findLast((step) => step.length > 0) ?? [];
  const errors = lines.filter((line) => ERROR_LINE.test(line)).slice(-MAX_LINES);
  const shown = errors.length > 0 ? errors : lines.slice(-LINES_WITHOUT_AN_ERROR);
  return shown.map((line) => withoutData(line).slice(0, MAX_LINE_LENGTH)).join(" · ") || null;
}
