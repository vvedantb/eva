const MAX_ERRORS = 3;
const MARKER = /SEEDRUN-[A-Z]+:[a-z0-9-]+/;

const HARMLESS = /\bNOTICE\b|, skipping$/;

const KNOWN_ERRORS: readonly RegExp[] = [
  /\b\w+ is still backfilling indexes/,
  /schema changed/,
  /does not match the schema/i,
  /No Convex backend answering/,
  /Environment variable \w+ is used in auth config file but its value was not set/,
  /\bMissing (?:env|environment) (?:var|variable)s?\b/i,
  /no space left on device/i,
  /out of memory|\bKilled\b/,
  /too many requests|toomanyrequests|rate limit(?:ed| exceeded)?/i,
  /password authentication failed|permission denied|access denied/i,
  /\b(?:401 Unauthorized|403 Forbidden|404 Not Found|500 Internal Server Error|502 Bad Gateway|503 Service Unavailable|504 Gateway Timeout)\b/i,
  /connection refused|connection timed out|could not resolve host|network is unreachable|TLS handshake timeout/i,
  /port is already allocated|address already in use/i,
  /Cannot connect to the Docker daemon/,
  /\bERR_[A-Z0-9_]+/,
  /\bnpm (?:ERR!|error) code [A-Z0-9_]+/,
  /violates (?:unique|foreign key|check|not-null) constraint(?: "[a-z0-9_]+")?/,
  /(?:relation|function|schema|type|extension|table) "[a-z0-9_.]+" (?:already exists|does not exist)/,
  /syntax error at or near/,
  /invalid input (?:syntax for type|value for enum) [a-z_]+/,
  /command not found|No such file or directory/i,
  /\bE(?:CONNREFUSED|CONNRESET|NOTFOUND|TIMEDOUT|AI_AGAIN|ACCES|NOENT|NOSPC|NOMEM|ADDRINUSE|PIPE)\b/,
];

/**
 * The errors that a failed command of a preparation printed, from the preparation's
 * log. `marker` comes after its output. The log has none when the preparation died. Eva
 * stores and shows this text, and a log can hold patient data and secrets. So this
 * returns only what matches a known error, never another part of the log.
 */
export function failureReason(log: string, marker: string): string | null {
  const end = log.indexOf(marker);
  const before = end === -1 ? log : log.slice(0, end);
  const after = end === -1 ? "" : log.slice(end);
  const output = `${before.split(MARKER).at(-1) ?? ""}\n${after}`;
  const errors = output.split(/[\r\n]+/).flatMap((line) => {
    if (HARMLESS.test(line)) return [];
    const known = KNOWN_ERRORS.map((error) => error.exec(line)?.[0]).find((text) => text !== undefined);
    return known === undefined ? [] : [known];
  });
  return [...new Set(errors)].slice(-MAX_ERRORS).join(", ") || null;
}
