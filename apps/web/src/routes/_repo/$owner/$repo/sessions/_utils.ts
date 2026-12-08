import type { Terminal } from "@xterm/xterm";
import type { FunctionReturnType } from "convex/server";
import { isJsonObject, type JsonObject, type JsonValue } from "@vvedantb/server";
import type { api } from "@eva/backend";
import type { PreviewPortOption } from "@/lib/components/PreviewNavBar";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";

const MAX_TERMINAL_HISTORY_CHARS = 500_000;
const FLUSH_DELAY_MS = 250;
const IMMEDIATE_FLUSH_CHARS = 4096;

type TerminalHistoryOwner =
  | { kind: "session"; sessionId: string }
  | { kind: "task"; taskId: string }
  | { kind: "project"; projectId: string };

export interface TerminalControlMessage {
  type: "control";
  status: string;
  error?: string;
}

export interface TerminalHistoryWriter {
  append: (chunk: string) => void;
  clear: () => void;
  dispose: () => void;
}

type TerminalHistorySetter = (
  value: string | ((current: string) => string),
) => void;

function parseJsonObject(raw: string): JsonObject | null {
  try {
    const parsed: JsonValue = JSON.parse(raw);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseVercelExitMessage(
  raw: string,
): { type: "exit"; code: number | undefined } | null {
  const parsed = parseJsonObject(raw);
  if (parsed?.type !== "exit") return null;
  return {
    type: "exit",
    code: typeof parsed.code === "number" ? parsed.code : undefined,
  };
}

export function parseTerminalControlMessage(
  raw: string,
): TerminalControlMessage | null {
  const parsed = parseJsonObject(raw);
  if (parsed?.type !== "control") return null;
  if (typeof parsed.status !== "string") return null;

  return {
    type: "control",
    status: parsed.status,
    error: typeof parsed.error === "string" ? parsed.error : undefined,
  };
}

/**
 * Vercel is the only sandbox provider, so the backend's `ptyProtocol` is
 * `v.literal("vercel")`. Kept as a named type rather than inlined because the
 * terminal still negotiates protocol with the server per connection.
 */
export type PtyProtocol = "vercel";

type VercelPtyOutboundMessage =
  | {
      type: "start";
      command: string;
      args: string[];
      env: string[];
      cwd: string;
      cols: number;
      rows: number;
    }
  | {
      type: "resize";
      cols: number;
      rows: number;
    };

/** Vercel controller-hosted PTY uses JSON control frames on the WebSocket. */
export function sendVercelPtyControl(
  ws: WebSocket,
  message: VercelPtyOutboundMessage,
): void {
  ws.send(JSON.stringify(message));
}

const VERCEL_PTY_CWD = "/tmp/repo";
const EVA_ENV_FILE = "/vercel/sandbox/.eva-env.sh";
const EVA_ENV_SOURCE_CMD = `[ -f ${EVA_ENV_FILE} ] && . ${EVA_ENV_FILE}`;

function safeVercelSessionName(sessionName: string | undefined): string {
  const source =
    sessionName !== undefined && sessionName.length > 0
      ? sessionName
      : "eva_terminal";
  const safe = source.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 96);
  return safe.length > 0 ? safe : "eva_terminal";
}

/** Matches Vercel sandbox CLI: token in URL, then a `start` frame launches the shell. */
export function startVercelPty(
  ws: WebSocket,
  opts: { cols: number; rows: number; cwd?: string; sessionName?: string },
): void {
  const cwd = opts.cwd ?? VERCEL_PTY_CWD;
  const sessionName = safeVercelSessionName(opts.sessionName);
  sendVercelPtyControl(ws, {
    type: "start",
    command: "bash",
    args: [
      "-lc",
      [
        `cd ${cwd} 2>/dev/null || cd /vercel/sandbox || true`,
        `if command -v tmux >/dev/null 2>&1; then`,
        `  tmux has-session -t ${sessionName} 2>/dev/null || tmux new-session -d -s ${sessionName} -c ${cwd} -- bash -c '${EVA_ENV_SOURCE_CMD}; exec bash -i'`,
        `  tmux set-option -g mouse off`,
        `  tmux set-option -t ${sessionName} mouse off`,
        `  tmux show-options -sv terminal-overrides | grep -q 'xterm.*smcup@.*rmcup@' || tmux set-option -as terminal-overrides ',xterm*:smcup@:rmcup@'`,
        `  tmux set-option -t ${sessionName} alternate-screen off`,
        `  tmux set-option -t ${sessionName} status off`,
        `  tmux set-option -t ${sessionName} history-limit 50000`,
        `  exec tmux attach-session -t ${sessionName}`,
        `fi`,
        `${EVA_ENV_SOURCE_CMD}`,
        `exec bash -l`,
      ].join("\n"),
    ],
    env: ["TERM=xterm-256color"],
    cwd,
    cols: opts.cols,
    rows: opts.rows,
  });
}

/**
 * Always consume wheel in the client: scroll xterm scrollback, never forward
 * to the PTY (no bash history, no tmux mouse tracking).
 */
export function attachNormalBufferWheelScroll(terminal: Terminal): () => void {
  terminal.attachCustomWheelEventHandler((event) => {
    const host = terminal.element;
    const lineHeight =
      terminal.rows > 0 && host ? host.clientHeight / terminal.rows : 16;
    const lines = Math.max(
      1,
      Math.round(Math.abs(event.deltaY) / Math.max(lineHeight, 1)),
    );
    terminal.scrollLines(event.deltaY < 0 ? -lines : lines);
    event.preventDefault();
    return false;
  });
  return () => {
    terminal.attachCustomWheelEventHandler(() => true);
  };
}

function boundedTerminalHistory(value: string): string {
  return value.length > MAX_TERMINAL_HISTORY_CHARS
    ? value.slice(-MAX_TERMINAL_HISTORY_CHARS)
    : value;
}

export function buildTerminalHistoryKey(
  owner: TerminalHistoryOwner,
  sandboxId: string,
  ptyInstanceId: string,
): string {
  const ownerId =
    owner.kind === "session"
      ? owner.sessionId
      : owner.kind === "task"
        ? owner.taskId
        : owner.projectId;
  return `eva:terminal-history:${owner.kind}:${ownerId}:${sandboxId}:${ptyInstanceId}`;
}

/** One row from `sessions.listRepos` — the primary repo or a linked clone. */
export type SessionRepoListItem = FunctionReturnType<
  typeof api.sessions.listRepos
>[number];

/**
 * Dev-server ports the Preview port control offers, one per checked-out repo.
 * Empty for a single-repo session, and for a multi-repo session whose linked
 * clones declare no dev port of their own — there is nothing to choose between,
 * so the port stays a plain input.
 */
export function previewPortOptions(
  repos: readonly SessionRepoListItem[] | undefined,
  primaryPort: number,
): PreviewPortOption[] {
  if (repos === undefined || repos.length <= 1) return [];
  const options: PreviewPortOption[] = [];
  const seenPorts = new Set<number>();
  for (const repo of repos) {
    const port = repo.kind === "primary" ? primaryPort : repo.devPort;
    if (port === undefined || seenPorts.has(port)) continue;
    seenPorts.add(port);
    options.push({ port, label: `${repoDisplayLabel(repo)} · ${port}` });
  }
  return options.length > 1 ? options : [];
}

export {
  codebaseNameCollides,
  isCodebaseLinked,
  pickableCodebaseRepos,
  resolveRepoGroupId,
  resolveRepoIds,
  toggleLinkedCodebase,
  type CodebaseGroup,
  type CodebaseRepoRow,
} from "@eva/shared/codebases";

export function createTerminalHistoryWriter(
  setHistory: TerminalHistorySetter,
): TerminalHistoryWriter {
  let pending = "";
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  function flush(): void {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (pending.length === 0) return;

    const chunk = pending;
    pending = "";
    setHistory((current) => boundedTerminalHistory(current + chunk));
  }

  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", flush);

  return {
    append(chunk: string): void {
      if (chunk.length === 0) return;
      pending += chunk;
      if (pending.length >= IMMEDIATE_FLUSH_CHARS) {
        flush();
        return;
      }
      if (flushTimer === null) {
        flushTimer = setTimeout(flush, FLUSH_DELAY_MS);
      }
    },
    clear(): void {
      pending = "";
      setHistory("");
    },
    dispose(): void {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    },
  };
}
