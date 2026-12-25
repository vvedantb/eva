"use node";

import { randomUUID } from "node:crypto";
import type { z } from "zod";
import {
  boatRequest,
  BoatApiError,
  commandResponse,
  commandStatusResponse,
  detachedResponse,
  emptyResponse,
  hostResponse,
  isBoatSandboxId,
  sandboxListResponse,
  sandboxPath,
  sandboxResponse,
  type BoatRequestOptions,
  type BoatSandbox,
} from "./boatApi";
import {
  SandboxProviderError,
  type BoatCredentials,
  type CreateSnapshotParams,
  type PreviewUrl,
  type SandboxClient,
  type SandboxCreateParams,
  type SandboxDesktop,
  type SandboxExecOptions,
  type SandboxExecResult,
  type SandboxGit,
  type SandboxHandle,
  type SandboxProviderKind,
  type SandboxSnapshotInfo,
  type SandboxState,
} from "./provider";
import { sandboxNetworkPolicy } from "./networkPolicy";
import { ShellDesktop, ShellGit } from "./shellCapabilities";
import { foreignSandboxDeployment } from "./tags";
import { EVA_ENV_SOURCE_CMD } from "./vercelEnvFile";

type BoatMachineType = "small" | "default" | "large";

function boatMachineType(vcpus: number): BoatMachineType {
  const configured = process.env.SANDBOX_BOAT_TYPE;
  if (configured === "small" || configured === "default") return configured;
  if (vcpus <= 2) return "small";
  return vcpus <= 4 ? "default" : "large";
}

const SYNC_EXEC_MAX_SECONDS = 600;
const MIN_READY_TIMEOUT_SECONDS = 180;
const TRIAL_MAX_TTL_SECONDS = 2 * 60 * 60;
const MAX_TTL_SECONDS = 30 * 24 * 60 * 60;
const STOP_CONFIRMATION_TIMEOUT_MS = 180_000;
const POLL_MS = 1_000;
const COMMAND_READY_TIMEOUT_MS = 30_000;
const NAME_MAX_LENGTH = 200;

const SOURCE_ENV = `${EVA_ENV_SOURCE_CMD};`;

function shq(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

const PERSIST_ROOT = "/home/user/.eva-persist";

const PERSISTED_PATHS: ReadonlyArray<readonly [path: string, store: string]> = [
  ["/tmp/repo", "repo"],
  ["/tmp/workspace", "workspace"],
  ["/vercel/sandbox", "vercel-sandbox"],
  ["/home/eva", "home-eva"],
];

/**
 * Runs on every create and every resume, before any caller I/O: recreates the
 * links above (they live outside the captured dirs, so they vanish on each
 * boot while their targets persist), and a temp dir on the same filesystem as
 * the repo (Convex's local backend renames temp files into its storage dir
 * and fails with EXDEV across mounts). Idempotent.
 *
 * Links stay root-owned: fs.protected_symlinks stops root following a
 * `user`-owned link in sticky /tmp, which broke every sudo exec in /tmp/repo.
 */
export const BOOTSTRAP_SCRIPT = [
  "set -e",
  `mkdir -p /home/user/tmp ${PERSISTED_PATHS.map(([, store]) => `${PERSIST_ROOT}/${store}`).join(" ")}`,
  `chmod 777 ${PERSIST_ROOT}/home-eva`,
  'link() { if [ -L "$1" ]; then sudo chown -h root:root "$1"; return 0; fi; if [ -d "$1" ]; then sudo cp -a "$1/." "$2/"; sudo rm -rf "$1"; fi; sudo mkdir -p "$(dirname "$1")"; sudo ln -sfn "$2" "$1"; }',
  ...PERSISTED_PATHS.map(
    ([path, store]) => `link ${path} ${PERSIST_ROOT}/${store}`,
  ),
  "[ -e /home/vercel-sandbox ] || sudo ln -s /home/user /home/vercel-sandbox",
  "printf '%s\\n' 'export TMPDIR=/home/user/tmp' 'export CONVEX_TMPDIR=/home/user/tmp' | sudo tee /etc/profile.d/eva-boat.sh >/dev/null",
].join("\n");

/** Maps Boat's sandbox state onto the neutral {@link SandboxState}. */
export function normalizeBoatState(raw: string): SandboxState {
  switch (raw) {
    case "ready":
    case "idle":
    case "running":
      return "running";
    case "archived":
      return "stopped";
    case "archiving":
    case "init":
    case "creating":
    case "provisioning":
    case "provisioned":
    case "cloning":
    case "resuming":
      return "starting";
    case "error":
      return "error";
    case "deleted":
    case "deleting":
      return "gone";
    default:
      return "unknown";
  }
}

/** Neutral snapshot status for a template sandbox. */
export function boatTemplateStatus(
  sandbox: BoatSandbox,
): SandboxSnapshotInfo["status"] {
  if (sandbox.state === "error" || sandbox.lastSnapshotStatus === "failed") {
    return "error";
  }
  if (sandbox.state === "archived" && sandbox.snapshotAvailable !== false) {
    return "ready";
  }
  return "pending";
}

/** Encodes labels into a sandbox name: `eva k=v k=v`. */
export function labelsToName(
  labels: Record<string, string> | undefined,
): string {
  const pairs = Object.entries(labels ?? {}).map(([k, v]) => `${k}=${v}`);
  return ["eva", ...pairs].join(" ").slice(0, NAME_MAX_LENGTH);
}

/** Decodes {@link labelsToName}; names Eva did not write yield `{}`. */
export function labelsFromName(name: string): Record<string, string> {
  const [head, ...pairs] = name.split(" ");
  if (head !== "eva") return {};
  const labels: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    if (at > 0) labels[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return labels;
}

function providerError(message: string, error: unknown): SandboxProviderError {
  if (error instanceof BoatApiError) {
    return new SandboxProviderError(`${message}: ${error.message}`, {
      httpStatus: error.status,
      detail: `${error.code}: ${error.message}`,
    });
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new SandboxProviderError(`${message}: ${detail}`, { detail });
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function isDirectWritePath(path: string): boolean {
  return (
    path.startsWith("/tmp/") ||
    path.startsWith("/home/user/") ||
    !path.startsWith("/")
  );
}

class BoatSandboxHandle implements SandboxHandle {
  readonly desktop: SandboxDesktop;

  constructor(
    private sandbox: BoatSandbox,
    private readonly creds: BoatCredentials,
  ) {
    this.desktop = new ShellDesktop(this);
  }

  private api<S extends z.ZodTypeAny>(
    schema: S,
    method: string,
    suffix: string,
    options?: BoatRequestOptions,
  ) {
    return boatRequest(
      this.creds.apiKey,
      schema,
      method,
      sandboxPath(this.sandbox.id, suffix),
      options,
    );
  }

  get git(): SandboxGit {
    return new ShellGit(this);
  }

  get id(): string {
    return this.sandbox.id;
  }
  get cpu(): number | undefined {
    return this.sandbox.vcpu ?? undefined;
  }
  get memory(): number | undefined {
    return this.sandbox.memoryGB ? this.sandbox.memoryGB * 1024 : undefined;
  }
  get disk(): number | undefined {
    return undefined;
  }
  get state(): SandboxState {
    return normalizeBoatState(this.sandbox.state);
  }
  get errorReason(): string | null {
    return this.sandbox.error ?? null;
  }

  async classifyForReconcile(): Promise<"alive" | "dead" | "transient"> {
    try {
      await this.refresh();
    } catch (error) {
      if (error instanceof SandboxProviderError && error.httpStatus === 404) {
        return "dead";
      }
      return "transient";
    }
    const state = this.state;
    if (state === "running") return "alive";
    if (state === "stopped" || state === "error" || state === "gone") {
      return "dead";
    }
    return "transient";
  }

  async refresh(): Promise<void> {
    try {
      this.sandbox = (await this.api(sandboxResponse, "GET", "")).sandbox;
    } catch (error) {
      throw providerError(`boat get failed (sandbox=${this.id})`, error);
    }
  }

  private wrap(cmd: string, opts?: SandboxExecOptions): string {
    const exports = Object.entries(opts?.env ?? {})
      .map(([k, v]) => `export ${k}=${shq(v)};`)
      .join(" ");
    const cd = opts?.cwd ? `cd ${shq(opts.cwd)} && ` : "";
    const script = `${SOURCE_ENV} ${exports} ${cd}${cmd}`;
    return opts?.sudo
      ? `sudo -E bash -lc ${shq(script)}`
      : `bash -lc ${shq(script)}`;
  }

  async exec(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    const timeoutSeconds = opts?.timeoutSeconds ?? SYNC_EXEC_MAX_SECONDS;
    if (timeoutSeconds > SYNC_EXEC_MAX_SECONDS) {
      return this.execLong(cmd, timeoutSeconds, opts);
    }
    try {
      const result = await this.api(commandResponse, "POST", "/commands", {
        body: {
          command: this.wrap(cmd, opts),
          timeoutSeconds: Math.max(1, Math.ceil(timeoutSeconds)),
        },
      });
      return {
        exitCode: result.exitCode ?? (result.timedOut ? 124 : 1),
        output: result.stdout + result.stderr,
      };
    } catch (error) {
      throw providerError(
        `boat exec failed (cwd=${opts?.cwd ?? "(default)"}, cmd=${cmd.slice(0, 120)})`,
        error,
      );
    }
  }

  private async execLong(
    cmd: string,
    timeoutSeconds: number,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    const processId = await this.startDetached(cmd, opts);
    const deadline = Date.now() + timeoutSeconds * 1000;
    while (Date.now() < deadline) {
      await sleep(2_000);
      const status = await this.api(
        commandStatusResponse,
        "GET",
        `/commands/${processId}`,
      );
      if (!status.running) {
        return {
          exitCode: status.exitCode ?? 1,
          output: status.stdout + status.stderr,
        };
      }
    }
    await this.exec(`kill ${processId} 2>/dev/null || true`, {
      timeoutSeconds: 10,
    });
    return { exitCode: 124, output: `timed out after ${timeoutSeconds}s` };
  }

  private async startDetached(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<number> {
    try {
      const { processId } = await this.api(
        detachedResponse,
        "POST",
        "/commands",
        { body: { command: this.wrap(cmd, opts), detached: true } },
      );
      return processId;
    } catch (error) {
      throw providerError(
        `boat detached exec failed (cmd=${cmd.slice(0, 120)})`,
        error,
      );
    }
  }

  async execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void> {
    await this.startDetached(cmd, opts);
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const encoded = {
      content:
        typeof content === "string"
          ? content
          : Buffer.from(content).toString("base64"),
      encoding: typeof content === "string" ? "utf8" : "base64",
    };
    const target = isDirectWritePath(path)
      ? path
      : `/tmp/.eva-upload-${randomUUID()}`;
    try {
      await this.api(emptyResponse, "PUT", "/files", {
        body: { path: target, ...encoded },
      });
    } catch (error) {
      throw providerError(`boat writeFile failed (path=${path})`, error);
    }
    if (target === path) return;
    const dir = path.slice(0, path.lastIndexOf("/")) || "/";
    const moved = await this.exec(
      `{ mkdir -p ${shq(dir)} 2>/dev/null && mv ${shq(target)} ${shq(path)}; } 2>/dev/null || { sudo mkdir -p ${shq(dir)} && sudo mv ${shq(target)} ${shq(path)} && sudo chown user:user ${shq(path)}; }`,
      { timeoutSeconds: 30 },
    );
    if (moved.exitCode !== 0) {
      throw new Error(
        `boat writeFile: could not move upload into ${path}: ${moved.output.slice(-500)}`,
      );
    }
  }

  async waitForCommands(): Promise<void> {
    const deadline = Date.now() + COMMAND_READY_TIMEOUT_MS;
    let lastError: unknown;
    while (Date.now() < deadline) {
      try {
        const probe = await this.exec("true", { timeoutSeconds: 10 });
        if (probe.exitCode === 0) return;
      } catch (error) {
        lastError = error;
      }
      await sleep(POLL_MS);
    }
    throw providerError(
      `boat sandbox ${this.id} did not accept commands within ${COMMAND_READY_TIMEOUT_MS / 1000}s`,
      lastError ?? "no response",
    );
  }

  async waitForRunning(timeoutSeconds: number): Promise<void> {
    const deadline = Date.now() + timeoutSeconds * 1000;
    while (Date.now() < deadline) {
      await this.refresh();
      const state = this.state;
      if (state === "running") {
        await this.waitForCommands();
        return;
      }
      if (state === "error" || state === "gone") {
        throw new SandboxProviderError(
          `boat sandbox ${this.id} entered ${this.sandbox.state}${this.sandbox.error ? `: ${this.sandbox.error}` : ""}`,
          { detail: this.sandbox.error ?? this.sandbox.state },
        );
      }
      await sleep(POLL_MS);
    }
    throw new SandboxProviderError(
      `boat start: sandbox ${this.id} did not reach running within ${timeoutSeconds}s (state: ${this.sandbox.state})`,
      { detail: "" },
    );
  }

  private async waitForArchived(): Promise<void> {
    const deadline = Date.now() + STOP_CONFIRMATION_TIMEOUT_MS;
    while (Date.now() < deadline) {
      await this.refresh();
      if (this.sandbox.state === "archived") return;
      if (this.sandbox.state === "error") {
        throw new Error(
          `boat stop: sandbox ${this.id} errored while stopping${this.sandbox.error ? `: ${this.sandbox.error}` : ""}`,
        );
      }
      await sleep(POLL_MS);
    }
    throw new Error(
      `boat stop: sandbox ${this.id} did not archive within ${STOP_CONFIRMATION_TIMEOUT_MS}ms (last state: ${this.sandbox.state})`,
    );
  }

  async start(
    timeoutSeconds: number,
    opts?: { resumeAfterStop?: boolean },
  ): Promise<void> {
    await this.refresh();
    if (this.state === "running") return;
    if (this.sandbox.state === "archiving") {
      await this.waitForArchived();
      if (opts?.resumeAfterStop !== true) {
        throw new Error(
          `boat start: sandbox ${this.id} was stopped while a start was in progress`,
        );
      }
    }
    if (this.sandbox.state === "archived") {
      try {
        this.sandbox = (
          await this.api(sandboxResponse, "POST", "/resume", { body: {} })
        ).sandbox;
      } catch (error) {
        throw providerError(`boat resume failed (sandbox=${this.id})`, error);
      }
    }
    await this.waitForRunning(
      Math.max(timeoutSeconds, MIN_READY_TIMEOUT_SECONDS),
    );
    await this.bootstrap();
  }

  async bootstrap(): Promise<void> {
    const boot = await this.exec(BOOTSTRAP_SCRIPT, { timeoutSeconds: 60 });
    if (boot.exitCode !== 0) {
      throw new Error(`boat bootstrap failed: ${boot.output.slice(-500)}`);
    }
  }

  async stop(): Promise<void> {
    await this.refresh();
    if (this.sandbox.state === "archived") return;
    if (this.sandbox.state !== "archiving") {
      try {
        await this.api(sandboxResponse, "POST", "/stop", { body: {} });
      } catch (error) {
        throw providerError(`boat stop failed (sandbox=${this.id})`, error);
      }
    }
    await this.waitForArchived();
  }

  async archive(): Promise<void> {
    await this.stop();
  }

  async extendTimeout(durationMs: number): Promise<void> {
    const archiveAt = this.sandbox.archiveAfter
      ? Date.parse(this.sandbox.archiveAfter)
      : undefined;
    if (archiveAt !== undefined && archiveAt - Date.now() > durationMs) return;
    const ttlSeconds = Math.min(Math.ceil(durationMs / 1000), MAX_TTL_SECONDS);
    try {
      this.sandbox = (
        await this.api(sandboxResponse, "PATCH", "", { body: { ttlSeconds } })
      ).sandbox;
    } catch (error) {
      throw providerError(
        `boat extendTimeout failed (sandbox=${this.id}, ttlSeconds=${ttlSeconds})`,
        error,
      );
    }
  }

  async delete(options?: {
    preserveSnapshotIds?: ReadonlyArray<string>;
  }): Promise<void> {
    if (options?.preserveSnapshotIds?.includes(this.id)) {
      console.log(`[boat] delete skipped: ${this.id} is a preserved template`);
      return;
    }
    try {
      await this.api(emptyResponse, "DELETE", "", {
        headers: { "X-Ascii-Confirm-Delete": this.id },
      });
    } catch (error) {
      if (error instanceof BoatApiError && error.status === 404) return;
      throw providerError(`boat delete failed (sandbox=${this.id})`, error);
    }
  }

  async previewUrl(port: number): Promise<PreviewUrl> {
    try {
      const { url } = await this.api(hostResponse, "POST", "/host", {
        body: { port, public: true },
      });
      return { url, port };
    } catch (error) {
      throw providerError(
        `boat host failed (sandbox=${this.id}, port=${port})`,
        error,
      );
    }
  }

  async createSnapshot(
    params: CreateSnapshotParams,
  ): Promise<{ snapshotId: string }> {
    try {
      await this.api(sandboxResponse, "PATCH", "", {
        body: { name: labelsToName({ template: params.name ?? "unnamed" }) },
      });
      await this.api(sandboxResponse, "POST", "/stop", { body: {} });
    } catch (error) {
      throw providerError(
        `boat createSnapshot failed (sandbox=${this.id}, name=${params.name ?? "unnamed"})`,
        error,
      );
    }
    return { snapshotId: this.id };
  }
}

class BoatSandboxClient implements SandboxClient {
  readonly kind: SandboxProviderKind = "boat";

  constructor(private readonly creds: BoatCredentials) {}

  private api<S extends z.ZodTypeAny>(
    schema: S,
    method: string,
    path: string,
    options?: BoatRequestOptions,
  ) {
    return boatRequest(this.creds.apiKey, schema, method, path, options);
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    if (sandboxNetworkPolicy(params.lifecycle.labels)) {
      throw new Error(
        "This repo has an outbound network policy (EVA_SANDBOX_EGRESS), which Eva does not apply on Boat. Use Vercel as its sandbox provider.",
      );
    }
    const ttlSeconds = Math.min(
      Math.max(params.lifecycle.autoStopMinutes, 24 * 60) * 60,
      MAX_TTL_SECONDS,
    );
    const body = {
      type: boatMachineType(params.vcpus ?? this.creds.vcpus),
      noEnv: true,
    };
    const source = params.forkFrom ?? params.snapshot;
    const template = source && isBoatSandboxId(source) ? source : undefined;
    if (source && !template) {
      console.warn(
        `[boat] ignoring non-Boat snapshot ${source}; booting a fresh sandbox`,
      );
    }
    const path = template ? sandboxPath(template, "/fork") : "/sandboxes";
    const post = (ttl: number) =>
      this.api(sandboxResponse, "POST", path, {
        body: { ...body, ttlSeconds: ttl },
        headers: { "Idempotency-Key": randomUUID() },
      });
    let created: BoatSandbox;
    try {
      try {
        created = (await post(ttlSeconds)).sandbox;
      } catch (error) {
        if (
          !(error instanceof BoatApiError) ||
          error.code !== "trial_auto_stop_required"
        ) {
          throw error;
        }
        created = (await post(TRIAL_MAX_TTL_SECONDS)).sandbox;
      }
    } catch (error) {
      throw providerError(
        `boat create failed (template=${template ?? "none"}, type=${body.type}, ttlSeconds=${ttlSeconds}, envKeys=[${Object.keys(params.envVars ?? {}).join(",")}])`,
        error,
      );
    }
    const handle = new BoatSandboxHandle(created, this.creds);
    try {
      await this.api(sandboxResponse, "PATCH", sandboxPath(created.id), {
        body: { name: labelsToName(params.lifecycle.labels) },
      });
      await handle.waitForRunning(
        Math.max(params.readyTimeoutSeconds ?? 0, MIN_READY_TIMEOUT_SECONDS),
      );
      await handle.bootstrap();
    } catch (error) {
      await handle.delete().catch(() => undefined);
      throw error;
    }
    console.log(
      `[boat] created sandbox=${created.id} template=${template ?? "none"} type=${body.type}`,
    );
    return handle;
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    let found: BoatSandbox;
    try {
      const { sandbox } = await this.api(
        sandboxResponse,
        "GET",
        sandboxPath(sandboxId),
      );
      found = sandbox;
    } catch (error) {
      throw providerError(`boat get failed (sandbox=${sandboxId})`, error);
    }
    const owner = foreignSandboxDeployment(labelsFromName(found.name));
    if (owner !== null) {
      const detail = `sandbox ${sandboxId} belongs to Convex deployment ${owner}`;
      throw new SandboxProviderError(detail, { httpStatus: 404, detail });
    }
    return new BoatSandboxHandle(found, this.creds);
  }

  async getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null> {
    if (!isBoatSandboxId(ref)) return null;
    try {
      const { sandbox } = await this.api(
        sandboxResponse,
        "GET",
        sandboxPath(ref),
      );
      const status = boatTemplateStatus(sandbox);
      return {
        id: sandbox.id,
        status,
        errorReason:
          status === "error" ? (sandbox.error ?? sandbox.state) : null,
        raw: sandbox.state,
      };
    } catch {
      return null;
    }
  }

  async deleteSnapshot(ref: string): Promise<boolean> {
    if (!isBoatSandboxId(ref)) return false;
    try {
      await this.api(emptyResponse, "DELETE", sandboxPath(ref), {
        headers: { "X-Ascii-Confirm-Delete": ref },
      });
      return true;
    } catch {
      return false;
    }
  }
}

/** Every sandbox on the account, with the labels Eva encoded into its name. */
export async function listBoatSandboxes(
  creds: Pick<BoatCredentials, "apiKey">,
): Promise<
  Array<{ id: string; state: string; labels: Record<string, string> }>
> {
  const out: Array<{
    id: string;
    state: string;
    labels: Record<string, string>;
  }> = [];
  let cursor: string | undefined;
  do {
    const page = await boatRequest(
      creds.apiKey,
      sandboxListResponse,
      "GET",
      `/sandboxes?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    for (const sandbox of page.sandboxes) {
      out.push({
        id: sandbox.id,
        state: sandbox.state,
        labels: labelsFromName(sandbox.name),
      });
    }
    cursor = page.pageInfo?.hasMore
      ? (page.pageInfo.nextCursor ?? undefined)
      : undefined;
  } while (cursor);
  return out;
}

/** Constructs a Boat-backed {@link SandboxClient}. */
export function createBoatClient(creds: BoatCredentials): SandboxClient {
  return new BoatSandboxClient(creds);
}
