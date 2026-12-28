"use node";

import { createHash, randomBytes, randomUUID } from "crypto";
import { z } from "zod";
import { errorMessage } from "@vvedantb/server";
import { sleep } from "../_shared/async";
import { driveCacheTeardownScript } from "./driveCache";
import { httpsCall, parseJson } from "./httpsCall";
import { sandboxNetworkPolicy } from "./networkPolicy";
import { SandboxProviderError, SandboxSnapshotMissingError } from "./provider";
import type {
  CreateSnapshotParams,
  PreviewUrl,
  SandboxClient,
  SandboxCreateParams,
  SandboxDesktop,
  SandboxExecOptions,
  SandboxExecResult,
  SandboxGit,
  SandboxHandle,
  SandboxListing,
  SandboxPolicyAudit,
  SandboxSnapshotInfo,
  SandboxSnapshotListing,
  SandboxState,
  SandboxTerminal,
} from "./provider";
import { fromSandboxRef, toSandboxRef } from "./sandboxRef";
import {
  OPEN_DOCKER_SOCKET,
  PREPARE_IMAGE,
  SANDBOX_USER,
  asSandboxUser,
  bindFolders,
  shellQuote,
} from "./sandboxShell";
import { ShellGit } from "./shellGit";
import { snapshotPruneScript } from "./snapshotPrune";
import {
  SANDBOX_TAG,
  foreignSandboxDeployment,
  resolveConvexDeploymentSlug,
} from "./tags";
import { openServerTerminal } from "./terminalServer";
import { XvncDesktop } from "./xvncDesktop";

const API = "https://boat.dev/api/v1";
const EVA_MARKER = "eva.sandbox";
const SNAPSHOT_PREFIX = "eva-";

const DATA_DIR = "/eva-disk";
const START_FILE = "/eva-disk/start.sh";
const READY_FILE = "/run/eva-ready";
const SWAP_FILE = "/eva-disk/swapfile";

const POLL_MS = 500;
const REQUEST_TIMEOUT_MS = 60_000;
const CREATE_TIMEOUT_MS = 240_000;
const STOP_TIMEOUT_MS = 180_000;
const SNAPSHOT_TIMEOUT_MS = 240_000;
const DEFAULT_EXEC_SECONDS = 540;
const MAX_COMMAND_SECONDS = 600;
const EXEC_GRACE_SECONDS = 10;
const WRITE_CHUNK_BYTES = 3_000_000;
const UNCLAIMED_SECONDS = 2 * 60 * 60;
const RUN_STDIN = 'bash -c "$(cat)" </dev/null';

const TYPE_BY_VCPUS: Record<number, string> = {
  2: "small",
  4: "default",
  8: "large",
};

const sandboxSchema = z.object({
  id: z.string(),
  state: z.string(),
  error: z.string().nullish(),
  labels: z.record(z.string(), z.string()).nullish(),
  ttlSeconds: z.number().nullish(),
  vcpu: z.number().nullish(),
  memoryGB: z.number().nullish(),
  createdAt: z.string(),
  stoppedAt: z.string().nullish(),
  network: z
    .object({ mode: z.string(), allow: z.array(z.string()).nullish() })
    .nullish(),
});
type Sandbox = z.infer<typeof sandboxSchema>;
const oneSandboxSchema = z.object({ sandbox: sandboxSchema });

const savedSchema = z.object({
  name: z.string(),
  status: z.string(),
  error: z.string().nullish(),
  createdAt: z.string(),
});
type Saved = z.infer<typeof savedSchema>;

const pageInfoSchema = z.object({ nextCursor: z.string().nullish() });
const commandSchema = z.object({
  exitCode: z.number().nullable(),
  stdout: z.string(),
  stderr: z.string(),
});

const failureSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.object({ retryable: z.boolean().nullish() }).nullish(),
  }),
});

function normalizeState(state: string): SandboxState {
  switch (state) {
    case "ready":
    case "idle":
    case "running":
      return "running";
    case "archived":
    case "error":
      return "stopped";
    case "provisioning":
    case "provisioned":
    case "cloning":
    case "archiving":
      return "starting";
    default:
      return "unknown";
  }
}

function normalizeSnapshotStatus(status: string): SandboxSnapshotInfo["status"] {
  if (status === "ready") return "ready";
  return status === "failed" ? "error" : "pending";
}

class BoatApi {
  constructor(private readonly apiKey: string) {}

  async call<T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    options: {
      body?: object;
      headers?: Record<string, string>;
      timeoutMs?: number;
      safeToRepeat?: boolean;
    } = {},
  ): Promise<T> {
    const deadline = Date.now() + (options.timeoutMs ?? REQUEST_TIMEOUT_MS);
    for (let attempt = 1; ; attempt += 1) {
      let failure: SandboxProviderError;
      let retry: boolean;
      try {
        const reply = await httpsCall(
          method,
          `${API}${path}`,
          {
            Authorization: `Bearer ${this.apiKey}`,
            ...(options.body ? { "content-type": "application/json" } : {}),
            ...options.headers,
          },
          options.body && JSON.stringify(options.body),
          Math.max(1_000, deadline - Date.now()),
        );
        const json = parseJson(reply.body);
        if (reply.status < 300) return schema.parse(json);
        const parsed = failureSchema.safeParse(json);
        const error = parsed.success
          ? parsed.data.error
          : { code: "unknown", message: reply.body.slice(0, 300), details: null };
        retry =
          reply.status === 429 ||
          reply.status === 503 ||
          error.code === "idempotency_in_progress" ||
          error.details?.retryable === true;
        failure = new SandboxProviderError(
          `boat ${method} ${path} failed (${reply.status} ${error.code}): ${error.message}`,
          { httpStatus: reply.status, detail: error.code },
        );
      } catch (error) {
        if (error instanceof z.ZodError) throw error;
        retry = method === "GET" || options.safeToRepeat === true;
        failure = new SandboxProviderError(
          `boat ${method} ${path} failed: ${errorMessage(error)}`,
          { detail: errorMessage(error) },
        );
      }
      const waitMs = Math.min(500 * 2 ** (attempt - 1), 5_000);
      if (!retry || Date.now() + waitMs >= deadline) throw failure;
      await sleep(waitMs);
    }
  }

  async sandbox(id: string): Promise<Sandbox> {
    return (await this.call("GET", `/sandboxes/${id}`, oneSandboxSchema)).sandbox;
  }

  async saved(name: string): Promise<Saved | null> {
    try {
      const { snapshot } = await this.call(
        "GET",
        `/saved-snapshots/${name}`,
        z.object({ snapshot: savedSchema }),
      );
      return snapshot;
    } catch (error) {
      if (error instanceof SandboxProviderError && error.httpStatus === 404) {
        return null;
      }
      throw error;
    }
  }

  async save(sandboxId: string, name: string): Promise<void> {
    try {
      await this.call("POST", "/saved-snapshots", z.object({}), {
        body: { sandboxId, name, exact: true },
        timeoutMs: 120_000,
      });
    } catch (error) {
      if (!(await this.saved(name))) throw error;
    }
  }

  async deleteSaved(name: string): Promise<void> {
    await this.call("DELETE", `/saved-snapshots/${name}`, z.object({}));
  }
}

const START_SCRIPT = [
  ...OPEN_DOCKER_SOCKET,
  ...bindFolders(DATA_DIR, ["/tmp", `/home/${SANDBOX_USER}/.cache`]),
  `chown ${SANDBOX_USER}: /home/${SANDBOX_USER}/.cache`,
  `touch ${READY_FILE}`,
].join("\n");

const ENSURE_STARTED = `[ -e ${READY_FILE} ] || flock /run/eva-start.lock sh ${START_FILE} >&2 || exit 1`;

const FIRST_START_SCRIPT = [
  PREPARE_IMAGE,
  `mkdir -p ${DATA_DIR}`,
  `printf %s ${shellQuote(START_SCRIPT)} > ${START_FILE}`,
].join(" && ");

class BoatSandboxHandle implements SandboxHandle {
  readonly desktop: SandboxDesktop;
  readonly swapFilePath = SWAP_FILE;

  constructor(
    private sandbox: Sandbox,
    private readonly api: BoatApi,
  ) {
    this.desktop = new XvncDesktop(this);
  }

  get git(): SandboxGit {
    return new ShellGit(this);
  }
  get id(): string {
    return toSandboxRef("boat", this.sandbox.id);
  }
  get cpu(): number | undefined {
    return this.sandbox.vcpu ?? undefined;
  }
  get memory(): number | undefined {
    return this.sandbox.memoryGB ? this.sandbox.memoryGB * 1024 : undefined;
  }
  get state(): SandboxState {
    return normalizeState(this.sandbox.state);
  }
  get errorReason(): string | null {
    return this.sandbox.error ?? null;
  }
  private get path(): string {
    return `/sandboxes/${this.sandbox.id}`;
  }

  async classifyForReconcile(): Promise<"alive" | "dead" | "transient"> {
    switch (this.state) {
      case "running":
        return "alive";
      case "stopped":
        return "dead";
      default:
        return "transient";
    }
  }

  private async runAsRoot(
    script: string,
    seconds: number,
    stdin?: string,
  ): Promise<SandboxExecResult> {
    const timeoutSeconds = Math.min(
      seconds + EXEC_GRACE_SECONDS,
      MAX_COMMAND_SECONDS,
    );
    const result = await this.api.call(
      "POST",
      `${this.path}/commands`,
      commandSchema,
      {
        body: { command: script, user: "root", timeoutSeconds, stdin },
        timeoutMs: (timeoutSeconds + EXEC_GRACE_SECONDS) * 1000,
      },
    );
    return {
      exitCode: result.exitCode ?? 1,
      output: result.stdout + result.stderr,
    };
  }

  async exec(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    const seconds = opts?.timeoutSeconds ?? DEFAULT_EXEC_SECONDS;
    return await this.runAsRoot(
      RUN_STDIN,
      seconds,
      `${ENSURE_STARTED}; timeout -k 5 ${seconds} ${asSandboxUser(cmd, opts)}`,
    );
  }

  async execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void> {
    await this.api.call("POST", `${this.path}/commands`, z.object({}), {
      body: {
        command: RUN_STDIN,
        stdin: `${ENSURE_STARTED}; ${asSandboxUser(cmd, opts)} >/dev/null 2>&1`,
        user: "root",
        detached: true,
      },
    });
  }

  private async mustRun(
    what: string,
    script: string,
    stdin?: string,
  ): Promise<void> {
    const result = await this.runAsRoot(script, 120, stdin);
    if (result.exitCode !== 0) {
      throw new Error(
        `boat ${what} failed on ${this.id}: ${result.output.slice(-500)}`,
      );
    }
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const bytes = Buffer.from(content);
    const target = shellQuote(path);
    const partial = `/tmp/.eva-write-${randomBytes(6).toString("hex")}`;
    const folder = `"$(dirname ${target})"`;
    for (let at = 0; at === 0 || at < bytes.length; at += WRITE_CHUNK_BYTES) {
      await this.mustRun(
        `writeFile ${path}`,
        `${ENSURE_STARTED}; base64 -d >> ${partial}`,
        bytes.subarray(at, at + WRITE_CHUNK_BYTES).toString("base64"),
      );
    }
    await this.mustRun(
      `writeFile ${path}`,
      [
        `[ -d ${folder} ] || sudo -u ${SANDBOX_USER} mkdir -p ${folder} 2>/dev/null || mkdir -p ${folder} || exit 1`,
        `chmod 644 ${partial}; [ -e ${target} ] && chmod --reference=${target} ${partial}`,
        `chown ${SANDBOX_USER}: ${partial} && mv -f ${partial} ${target}`,
      ].join("\n"),
    );
  }

  async waitFor(state: SandboxState, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      await this.refresh();
      if (this.state === state) return;
      if (this.sandbox.state === "error" || Date.now() > deadline) {
        throw new SandboxProviderError(
          `boat: sandbox ${this.id} is ${this.sandbox.state}, expected ${state}: ${this.sandbox.error ?? ""}`,
          { detail: this.sandbox.state },
        );
      }
      await sleep(POLL_MS);
    }
  }

  async prepareImage(): Promise<void> {
    await this.mustRun("set-up", FIRST_START_SCRIPT);
    await this.mustRun("set-up", ENSURE_STARTED);
  }

  async start(
    timeoutSeconds: number,
    opts?: { resumeAfterStop?: boolean },
  ): Promise<void> {
    const deadline = Date.now() + timeoutSeconds * 1000;
    const left = () => Math.max(1_000, deadline - Date.now());
    await this.refresh();
    if (this.state === "running") return;
    if (this.sandbox.state === "archiving") {
      await this.waitFor("stopped", left());
      if (!opts?.resumeAfterStop) {
        throw new Error(
          `boat start: sandbox ${this.id} was stopped while a start was in progress`,
        );
      }
    }
    if (this.state === "stopped") {
      await this.resume(left());
    }
    await this.waitFor("running", left());
    await this.mustRun("start", ENSURE_STARTED);
  }

  private async resume(timeoutMs: number): Promise<void> {
    const policy = sandboxNetworkPolicy(this.sandbox.labels ?? undefined);
    if (policy) {
      await this.api.call("PUT", `${this.path}/network`, z.object({}), {
        body: { mode: "allow", allow: policy.allow },
        safeToRepeat: true,
      });
    }
    try {
      await this.api.call("POST", `${this.path}/resume`, z.object({}), {
        body: { ttlSeconds: null, freshMachine: true },
        timeoutMs,
      });
    } catch (error) {
      await this.refresh();
      if (this.state === "stopped") throw error;
    }
  }

  async stop(): Promise<void> {
    await this.refresh();
    if (this.sandbox.state === "archived") return;
    if (this.sandbox.state === "error") {
      await this.api.call("POST", `${this.path}/stop`, z.object({})).catch(() => null);
      return;
    }
    if (this.sandbox.state !== "archiving") {
      await this.runAsRoot("sync", 60).catch(() => null);
      await this.api.call("POST", `${this.path}/stop`, z.object({}), {
        timeoutMs: STOP_TIMEOUT_MS,
        safeToRepeat: true,
      });
    }
    await this.waitFor("stopped", STOP_TIMEOUT_MS);
  }

  async archive(): Promise<void> {
    await this.stop();
  }

  async extendTimeout(): Promise<void> {}

  async delete(): Promise<void> {
    try {
      await this.api.call("DELETE", this.path, z.object({}), {
        headers: { "X-Ascii-Confirm-Delete": this.sandbox.id },
        safeToRepeat: true,
      });
    } catch (error) {
      if (error instanceof SandboxProviderError && error.httpStatus === 404) {
        return;
      }
      console.warn(`[boat] delete failed ${this.id}: ${errorMessage(error)}`);
    }
  }

  async refresh(): Promise<void> {
    this.sandbox = await this.api.sandbox(this.sandbox.id);
  }

  async previewUrl(port: number): Promise<PreviewUrl> {
    const { url } = await this.api.call(
      "POST",
      `${this.path}/host`,
      z.object({ url: z.string() }),
      { body: { port, public: true }, safeToRepeat: true },
    );
    return { url, port };
  }

  openTerminal(): Promise<SandboxTerminal> {
    return openServerTerminal(this);
  }

  async createSnapshot(
    params: CreateSnapshotParams,
  ): Promise<{ snapshotId: string }> {
    for (const script of [driveCacheTeardownScript(), snapshotPruneScript()]) {
      try {
        await this.exec(script, { cwd: "/", timeoutSeconds: 120 });
      } catch (error) {
        console.warn(
          `[boat] prune before snapshot failed on ${this.id} (continuing): ${errorMessage(error)}`,
        );
      }
    }
    await this.runAsRoot("sync", 60);
    const name = snapshotName();
    console.log(
      `[boat] snapshot ${name} of ${this.id} for ${params.name ?? "unnamed"}`,
    );
    await this.api.save(this.sandbox.id, name);
    return { snapshotId: toSandboxRef("boat", name) };
  }
}

function snapshotPrefix(): string {
  return `${SNAPSHOT_PREFIX}${resolveConvexDeploymentSlug() ?? "local"}-`;
}

function snapshotName(): string {
  return `${snapshotPrefix()}${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
}

class BoatSandboxClient implements SandboxClient {
  readonly kind = "boat";
  readonly accountKey: string;
  private readonly api: BoatApi;

  constructor(
    apiKey: string,
    private readonly vcpus: number,
  ) {
    this.api = new BoatApi(apiKey);
    this.accountKey = `boat:${createHash("sha256").update(apiKey).digest("hex").slice(0, 16)}`;
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    if (!params.forkFrom) {
      return await this.createFrom(
        params,
        params.snapshot && fromSandboxRef("boat", params.snapshot),
      );
    }
    const copy = snapshotName();
    try {
      await this.api.save(fromSandboxRef("boat", params.forkFrom), copy);
      const deadline = Date.now() + SNAPSHOT_TIMEOUT_MS;
      for (;;) {
        const saved = await this.api.saved(copy);
        if (saved?.status === "ready") break;
        if (!saved || saved.status === "failed" || Date.now() > deadline) {
          throw new Error(
            `boat could not copy ${params.forkFrom}: ${saved?.error ?? saved?.status ?? "the copy is gone"}`,
          );
        }
        await sleep(POLL_MS);
      }
      return await this.createFrom(params, copy);
    } finally {
      await this.api.deleteSaved(copy).catch((error) => {
        console.warn(`[boat] copy ${copy} was not deleted: ${errorMessage(error)}`);
      });
    }
  }

  private async createFrom(
    params: SandboxCreateParams,
    from: string | undefined,
  ): Promise<SandboxHandle> {
    const vcpus = params.vcpus ?? this.vcpus;
    const type = TYPE_BY_VCPUS[vcpus];
    if (!type) throw new Error(`boat has no ${vcpus} vCPU size`);
    const policy = sandboxNetworkPolicy(params.lifecycle.labels);
    let created: Sandbox;
    try {
      const reply = await this.api.call("POST", "/sandboxes", oneSandboxSchema, {
        body: {
          type,
          ttlSeconds: UNCLAIMED_SECONDS,
          noEnv: true,
          labels: { ...params.lifecycle.labels, [EVA_MARKER]: "true" },
          network: policy
            ? { mode: "allow", allow: policy.allow }
            : { mode: "open" },
          ...(from ? { from, keepFiles: true } : {}),
        },
        headers: { "Idempotency-Key": randomUUID() },
        timeoutMs: CREATE_TIMEOUT_MS,
        safeToRepeat: true,
      });
      created = reply.sandbox;
    } catch (error) {
      if (
        from &&
        error instanceof SandboxProviderError &&
        error.detail === "snapshot_not_found"
      ) {
        throw new SandboxSnapshotMissingError(from);
      }
      throw error;
    }
    const handle = new BoatSandboxHandle(created, this.api);
    try {
      await handle.waitFor("running", CREATE_TIMEOUT_MS);
      await handle.prepareImage();
    } catch (error) {
      await handle.delete();
      throw error;
    }
    console.log(
      `[boat] created sandbox=${handle.id} vcpus=${vcpus} forkFrom=${params.forkFrom ?? "none"} sourceSnapshot=${params.snapshot ?? "none"}`,
    );
    return handle;
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    const sandbox = await this.api.sandbox(fromSandboxRef("boat", sandboxId));
    const owner = foreignSandboxDeployment(sandbox.labels ?? undefined);
    if (owner !== null) {
      const detail = `sandbox ${sandboxId} belongs to Convex deployment ${owner}`;
      throw new SandboxProviderError(detail, { httpStatus: 404, detail });
    }
    if (sandbox.ttlSeconds && normalizeState(sandbox.state) !== "stopped") {
      await this.api.call("PATCH", `/sandboxes/${sandbox.id}`, z.object({}), {
        body: { ttlSeconds: null },
        safeToRepeat: true,
      }).catch((error) => {
        console.warn(`[boat] time limit stays on ${sandboxId}: ${errorMessage(error)}`);
      });
    }
    return new BoatSandboxHandle(sandbox, this.api);
  }

  async getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null> {
    const saved = await this.api
      .saved(fromSandboxRef("boat", ref))
      .catch(() => null);
    return (
      saved && {
        id: ref,
        status: normalizeSnapshotStatus(saved.status),
        errorReason: saved.error ?? null,
        raw: saved.status,
      }
    );
  }

  async deleteSnapshot(ref: string): Promise<boolean> {
    try {
      await this.api.deleteSaved(fromSandboxRef("boat", ref));
      return true;
    } catch {
      return false;
    }
  }

  async deleteReadySnapshot(ref: string): Promise<boolean> {
    const name = fromSandboxRef("boat", ref);
    const saved = await this.api.saved(name);
    if (saved?.status !== "ready") return false;
    await this.api.deleteSaved(name);
    return true;
  }

  private async *evaSandboxes(): AsyncGenerator<Sandbox> {
    let cursor: string | null | undefined;
    do {
      const page = await this.api.call(
        "GET",
        `/sandboxes?limit=200&label=${EVA_MARKER}=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        z.object({ sandboxes: z.array(sandboxSchema), pageInfo: pageInfoSchema }),
      );
      yield* page.sandboxes;
      cursor = page.pageInfo.nextCursor;
    } while (cursor);
  }

  async *list(): AsyncGenerator<SandboxListing> {
    for await (const sandbox of this.evaSandboxes()) {
      yield {
        id: toSandboxRef("boat", sandbox.id),
        state: normalizeState(sandbox.state),
        labels: sandbox.labels ?? undefined,
        stateChangedAt: Date.parse(sandbox.stoppedAt ?? sandbox.createdAt),
        currentSnapshotId: undefined,
      };
    }
  }

  async *listSnapshots(): AsyncGenerator<SandboxSnapshotListing> {
    const { snapshots } = await this.api.call(
      "GET",
      `/saved-snapshots?namePrefix=${snapshotPrefix()}`,
      z.object({ snapshots: z.array(savedSchema) }),
    );
    for (const saved of snapshots) {
      yield {
        id: toSandboxRef("boat", saved.name),
        status: normalizeSnapshotStatus(saved.status),
        lastUsedAt: Date.parse(saved.createdAt),
      };
    }
  }

  async *auditPolicies(deployment: string): AsyncGenerator<SandboxPolicyAudit> {
    for await (const sandbox of this.evaSandboxes()) {
      const tags = sandbox.labels ?? undefined;
      if (tags?.[SANDBOX_TAG.deployment] !== deployment) continue;
      const expected = sandboxNetworkPolicy(tags);
      const actual =
        sandbox.network?.mode === "allow"
          ? [...(sandbox.network.allow ?? [])].sort().join()
          : null;
      yield {
        sandboxId: toSandboxRef("boat", sandbox.id),
        network: !expected
          ? "not-enforced"
          : actual === expected.allow.join()
            ? null
            : "domains",
        retentionDrift: false,
      };
    }
  }
}

/**
 * boat virtual machines behind Eva's provider contract. How it differs from
 * Vercel, from the live trial in `scripts/boat-sandbox-spike`:
 *
 * - Eva stops idle sandboxes itself. boat's own auto-stop is on only until Eva
 *   first looks a sandbox up by its stored id, so one that a crashed create left
 *   behind stops by itself.
 * - A resume asks for a fresh machine. The old one can come back with its
 *   processes alive, and Eva has ended the access of those.
 * - boat keeps the text of each command in its history, but not the input. So
 *   scripts, which can hold tokens, go in as input.
 * - A sandbox in boat's `error` state can resume from its last snapshot, so it
 *   reads as stopped and never as lost.
 * - boat does not keep `/tmp` or a home's `.cache`. Both are bind-mounted from
 *   `/eva-disk`, again at every start, because a resume can get a new machine.
 * - A direct fork copies the last background snapshot, which can lack the last
 *   writes. A fork here goes through an exact saved snapshot.
 * - `noEnv` keeps the account's own secrets out. `keepFiles` keeps the files that
 *   the app's own set-up wrote.
 * - Commands run as the user and home that Eva's shared scripts know from
 *   Vercel.
 * - A sweep sees only sandboxes that carry Eva's marker and snapshots that
 *   carry this deployment's prefix, so nothing else in the account is touched.
 */
export function createBoatClient(apiKey: string, vcpus: number): SandboxClient {
  return new BoatSandboxClient(apiKey, vcpus);
}
