import type { ComputerReply, ComputerRequest, OwnFolder } from "@eva/shared/computerProtocol";
import type { DesktopStreamer } from "./desktopStreamer";

import {
  DEFAULT_PREVIEW_PORT,
  DESKTOP_PORT,
  EDITOR_PORT,
  type SandboxProviderKind,
} from "@eva/shared";

export type { SandboxProviderKind };

/** Every place a sandbox can run: an app's cloud provider, or a linked computer. */
export type SandboxKind = SandboxProviderKind | "computer";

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
 * policy that decides which role a sandbox gets. `volumeKey` is stable per
 * volume; the provider derives its own volume name from it.
 */
export interface SandboxMount {
  path: string;
  volumeKey: string;
  mode: "read-write" | "snapshot";
}

export const COORDINATOR_VCPUS = 2;

/** Ports each sandbox exposes from the start. 54321 is Supabase's API. */
export const DEFAULT_EXPOSED_PORTS: ReadonlyArray<number> = [
  DEFAULT_PREVIEW_PORT,
  EDITOR_PORT,
  DESKTOP_PORT,
  54321,
];

export interface SandboxCreateParams {
  snapshot?: string;
  forkFrom?: string;
  computerId?: string;
  ownFolder?: OwnFolder;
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

/**
 * A new interactive shell that the browser connects to directly. `protocol`
 * names the messages on the socket; every provider speaks Vercel's.
 */
export interface SandboxTerminal {
  protocol: "vercel";
  wsUrl: string;
  authToken: string;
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

/**
 * One sandbox. `swapFilePath` is set when the provider cannot swap on the root
 * file system.
 */
export interface SandboxHandle {
  readonly id: string;
  readonly swapFilePath?: string;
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

  openTerminal(): Promise<SandboxTerminal>;

  createSnapshot(params: CreateSnapshotParams): Promise<{ snapshotId: string }>;

  readonly git: SandboxGit;

  readonly desktop?: SandboxDesktop;
}

export interface SandboxListing {
  id: string;
  state: SandboxState;
  labels: Record<string, string> | undefined;
  stateChangedAt: number;
  currentSnapshotId: string | undefined;
}

export interface SandboxSnapshotListing {
  id: string;
  status: SandboxSnapshotInfo["status"];
  lastUsedAt: number;
}

/**
 * One sandbox compared with Eva's network and snapshot rules. `network` is
 * `null` when it matches and `not-enforced` when no allowlist is configured yet.
 */
export interface SandboxPolicyAudit {
  sandboxId: string;
  network: string | null;
  retentionDrift: boolean;
}

/**
 * Everything Eva needs from a sandbox provider. Code outside `_sandbox/` works
 * with this and {@link SandboxHandle} only, never with a provider SDK. To add a
 * provider: implement both, add its credentials to {@link SandboxCredentials},
 * and return it from `./factory.ts`.
 *
 * - `accountKey` is equal for two clients that see the same sandboxes, so a
 *   sweep over many repos visits an account once.
 * - `deleteSnapshot` never throws. `deleteReadySnapshot` throws when the delete
 *   fails, and returns false when the snapshot is not ready.
 */
export interface SandboxClient {
  readonly kind: SandboxKind;
  readonly accountKey: string;

  create(params: SandboxCreateParams): Promise<SandboxHandle>;
  get(sandboxId: string): Promise<SandboxHandle>;

  getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null>;
  deleteSnapshot(ref: string): Promise<boolean>;

  list(): AsyncIterable<SandboxListing>;
  listSnapshots(): AsyncIterable<SandboxSnapshotListing>;
  deleteReadySnapshot(ref: string): Promise<boolean>;
  auditPolicies(deployment: string): AsyncIterable<SandboxPolicyAudit>;
}

export type SandboxProviderCredentials =
  | { kind: "vercel"; token: string; teamId: string; projectId: string }
  | { kind: "agent37" | "boat"; apiKey: string };

/**
 * Reaches a person's own computer. `send` waits for the answer. `lastingHost` is
 * null when this Eva cannot give a port an address that stays, and `dropHosts`
 * ends those of a deleted sandbox.
 */
export interface ComputerTransport {
  send(
    computerId: string,
    request: ComputerRequest,
    timeoutMs: number,
  ): Promise<ComputerReply>;
  lastingHost(computerId: string, sandboxName: string, port: number): Promise<string | null>;
  dropHosts(computerId: string, sandboxName: string): Promise<void>;
}

/**
 * Keys for every provider an app can reach. New sandboxes go to `newOn`; the
 * other keys serve sandboxes made before the app's setting changed. `newOn`
 * can lack a key: then only existing sandboxes can be reached, and `missing`
 * says what to set. With no key at all, a person's computers still work.
 */
export interface SandboxCredentials {
  newOn: SandboxProviderKind;
  available: SandboxProviderCredentials[];
  missing: string | null;
  computers: ComputerTransport | null;
  vcpus: number;
}

/** The snapshot a create asked for is gone, so the caller clones instead. */
export class SandboxSnapshotMissingError extends Error {
  constructor(ref: string) {
    super(`Sandbox snapshot ${ref} does not exist`);
    this.name = "SandboxSnapshotMissingError";
  }
}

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

/**
 * A person's computer that is off or was removed from Eva. Nothing on it can be
 * reached now, so there is nothing for Eva to stop.
 */
export class ComputerUnreachableError extends SandboxProviderError {
  constructor(detail: string) {
    super(detail, { detail });
    this.name = "ComputerUnreachableError";
  }
}
