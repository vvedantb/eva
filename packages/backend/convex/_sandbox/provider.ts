import type { DesktopStreamer } from "./desktopStreamer";

/** Which backend fulfils sandbox operations. */
export type SandboxProviderKind = "vercel" | "boat";

export type SandboxState =
  | "running"
  | "stopped"
  | "archived"
  | "restoring"
  | "starting"
  | "error"
  | "gone"
  | "unknown";

export interface SandboxExecResult {
  exitCode: number;
  output: string;
}

export interface SandboxExecOptions {
  cwd?: string;
  env?: Record<string, string>;
  timeoutSeconds?: number;
  sudo?: boolean;
}

export interface SandboxLifecycleParams {
  autoStopMinutes: number;
  autoArchiveMinutes?: number;
  autoDeleteMinutes?: number;
  ephemeral?: boolean;
  labels?: Record<string, string>;
}

/**
 * A persistent named volume to attach at create time, keyed by mount path.
 *
 * `read-write` takes an exclusive lock on the volume — at most one sandbox may
 * hold it. `snapshot` mounts a read-only view frozen at mount time and has no
 * such limit. Vercel fulfils these with Drives; see `./driveCache.ts` for the
 * policy that decides which role a sandbox gets.
 */
export interface SandboxMount {
  path: string;
  volumeName: string;
  mode: "read-write" | "snapshot";
}

export const COORDINATOR_VCPUS = 2;

export interface SandboxCreateParams {
  snapshot?: string;
  forkFrom?: string;
  image?: string;
  envVars: Record<string, string>;
  lifecycle: SandboxLifecycleParams;
  ports?: number[];
  readyTimeoutSeconds?: number;
  mounts?: SandboxMount[];
  vcpus?: number;
}

export interface SandboxSnapshotInfo {
  id: string;
  status: "ready" | "pending" | "error";
  errorReason: string | null;
  raw: string;
}

export interface CreateSnapshotParams {
  name?: string;
}

export interface PreviewUrl {
  url: string;
  port: number;
}

export interface SandboxGit {
  branches(workspaceDir: string): Promise<{ branches: string[] }>;
  clone(
    url: string,
    dest: string,
    authUser: string,
    authToken: string,
  ): Promise<void>;
  checkoutBranch(workspaceDir: string, branchName: string): Promise<void>;
}

export interface SandboxDesktop {
  start(): Promise<DesktopStreamer>;
  stop(): Promise<void>;
}

export interface SandboxHandle {
  readonly id: string;
  readonly cpu?: number;
  readonly memory?: number;
  readonly disk?: number;

  readonly state: SandboxState;
  readonly errorReason: string | null;

  classifyForReconcile(): Promise<"alive" | "dead" | "transient">;

  exec(cmd: string, opts?: SandboxExecOptions): Promise<SandboxExecResult>;

  execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void>;

  writeFile(path: string, content: string | Uint8Array): Promise<void>;

  start(
    timeoutSeconds: number,
    opts?: { resumeAfterStop?: boolean },
  ): Promise<void>;
  stop(): Promise<void>;
  archive(): Promise<void>;
  extendTimeout(durationMs: number): Promise<void>;
  delete(options?: {
    preserveSnapshotIds?: ReadonlyArray<string>;
  }): Promise<void>;
  refresh(): Promise<void>;

  previewUrl(port: number, ttlSeconds?: number): Promise<PreviewUrl>;

  createSnapshot(params: CreateSnapshotParams): Promise<{ snapshotId: string }>;

  readonly git: SandboxGit;

  readonly desktop?: SandboxDesktop;
}

export interface SandboxClient {
  readonly kind: SandboxProviderKind;

  create(params: SandboxCreateParams): Promise<SandboxHandle>;
  get(sandboxId: string): Promise<SandboxHandle>;

  getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null>;
  deleteSnapshot(ref: string): Promise<boolean>;
}

export interface VercelCredentials {
  token: string;
  teamId: string;
  projectId: string;
  vcpus: number;
}

export interface BoatCredentials {
  apiKey: string;
  vcpus: number;
}

/**
 * Credentials for a repo. `preferred` creates new sandboxes; the other
 * provider's credentials, when present, still reach sandboxes and snapshots it
 * created before the repo switched (routed by id, see `./factory.ts`).
 */
export type SandboxCredentials =
  | { preferred: "vercel"; vercel: VercelCredentials; boat?: BoatCredentials }
  | { preferred: "boat"; boat: BoatCredentials; vercel?: VercelCredentials };

/**
 * A failure of the *provider client itself* — the HTTP call to the sandbox API
 * failed, not a command inside a sandbox.
 *
 * Adapters throw this instead of a bare `Error` so the structured part of the
 * SDK's failure (HTTP status) survives being wrapped with eva's context. The
 * SDK's own message is only the status line ("Status code 404 is not ok") and
 * `JSON.stringify` drops a fetch `Response`, so without this the status was
 * lost and the only remaining signal was substring-matching prose.
 *
 * This type is also the gate for message-based classification: only a
 * `SandboxProviderError`'s {@link detail} may be pattern-matched, which is what
 * makes it impossible for in-sandbox command output to be read as "the sandbox
 * is gone". See `_sandbox_runtime/sandboxErrors.ts`.
 */
export class SandboxProviderError extends Error {
  readonly httpStatus: number | undefined;
  readonly detail: string;

  constructor(
    message: string,
    options: { httpStatus?: number; detail: string },
  ) {
    super(message);
    this.name = "SandboxProviderError";
    this.httpStatus = options.httpStatus;
    this.detail = options.detail;
  }
}
