const TOKEN_START = String.raw`(?:(?<![A-Za-z0-9_])|(?<=%[0-9A-Fa-f]{2}))`;

const KEY_BREAK = String.raw`(?:\s|\\[nr]|\d{1,5}[\t→:])`;
const KEY_BODY = String.raw`(?:${KEY_BREAK}*[A-Za-z0-9+/]{16,}={0,2})+(?:${KEY_BREAK}*[A-Za-z0-9+/]{1,15}={0,2}(?=${KEY_BREAK}*-----END))?`;
const KEY_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const KEY_LINE_LENGTH = 40;

const SECRET_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/gh[spour]_[A-Za-z0-9_]+/g, "***"],
  [new RegExp(String.raw`${TOKEN_START}github_pat_[A-Za-z0-9_]+`, "g"), "***"],
  [new RegExp(String.raw`${TOKEN_START}sk-[A-Za-z0-9_-]{10,}\b`, "g"), "***"],
  [new RegExp(String.raw`${TOKEN_START}AKIA[0-9A-Z]{16}\b`, "g"), "***"],
  [/(?<=\bBearer\s+)[A-Za-z0-9._~+/=-]{20,}/gi, "***"],
  [new RegExp(String.raw`${TOKEN_START}eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9._-]+`, "g"), "***"],
  [new RegExp(String.raw`(-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)${KEY_BODY}`, "g"), "$1***"],
  [new RegExp(String.raw`MII[A-Za-z0-9+/]{3}IBA[AD]${KEY_BODY}`, "g"), "***"],
  [/(\\?"d\\?"\s*:\s*\\?")[A-Za-z0-9_-]{40,}/g, "$1***"],
  [/\/\/([^/\s:@]+):[^@\s/]+@/g, "//$1:***@"],
];

function beforeKeyBreaks(text: string, end: number): number {
  let index = end;
  for (;;) {
    if (/[nr]/.test(text.charAt(index - 1)) && text.charAt(index - 2) === "\\") index -= 2;
    else if (/[\s\\]/.test(text.charAt(index - 1))) index -= 1;
    else return index;
  }
}

function keyBodyStart(text: string, end: number): number {
  let start = end;
  let foundKeyLine = false;
  for (;;) {
    const lineEnd = beforeKeyBreaks(text, start);
    let lineStart = lineEnd;
    while (/[A-Za-z0-9+/=]/.test(text.charAt(lineStart - 1))) lineStart -= 1;
    const isKeyLine = lineEnd - lineStart >= KEY_LINE_LENGTH;
    const isShortLastLine = start === end && lineEnd > lineStart;
    if (!isKeyLine && !isShortLastLine) return foundKeyLine ? start : end;
    foundKeyLine ||= isKeyLine;
    start = lineStart;
  }
}

function redactKeyTails(text: string): string {
  let out = "";
  let from = 0;
  for (const { index } of text.matchAll(KEY_END)) {
    const start = Math.max(from, keyBodyStart(text, index));
    out += text.slice(from, start) + (start < index ? "***" : "");
    from = index;
  }
  return out + text.slice(from);
}

export function redactSecrets(text: string): string {
  let out = redactKeyTails(text);
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}
