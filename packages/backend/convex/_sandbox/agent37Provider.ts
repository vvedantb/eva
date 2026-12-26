"use node";

import { createHash, randomBytes, randomUUID } from "crypto";
import { request } from "https";
import { z } from "zod";
import { errorMessage } from "@vvedantb/server";
import { driveCacheTeardownScript } from "./driveCache";
import { EVA_ENV_SOURCE_CMD } from "./evaEnvFile";
import { sandboxNetworkPolicy } from "./networkPolicy";
import {
  DEFAULT_EXPOSED_PORTS,
  SandboxProviderError,
  SandboxSnapshotMissingError,
} from "./provider";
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
import { ShellGit } from "./shellGit";
import { snapshotPruneScript } from "./snapshotPrune";
import {
  SANDBOX_TAG,
  foreignSandboxDeployment,
  resolveConvexDeploymentSlug,
} from "./tags";
import { openServerTerminal } from "./terminalServer";
import { XvncDesktop } from "./xvncDesktop";
import { sleep } from "../_shared/async";

const API = "https://api.agent37.com/v1";
const EXEC_API = "https://sandbox.agent37.app/v1";
const TEMPLATE = "agent37-ubuntu";
const DISK_GB = 40;

const EVA_MARKER = "eva.sandbox";
const SNAPSHOT_PREFIX = "eva-";

const USER = "vercel-sandbox";
const START_FILE = "/root/eva-start.sh";
const READY_FILE = "/run/eva-ready";
const NODE_VERSION = "v24.24.0";
const DATA_DIR = "/root/eva-disk";
const SWAP_FILE = "/root/eva-swapfile";

const POLL_MS = 500;
const REQUEST_TIMEOUT_MS = 60_000;
const CREATE_TIMEOUT_MS = 240_000;
const STOP_TIMEOUT_MS = 180_000;
const DEFAULT_EXEC_SECONDS = 540;
const EXEC_GRACE_MS = 10_000;
const MAX_REQUEST_BYTES = 1_000_000;
const WRITE_CHUNK_CHARS = MAX_REQUEST_BYTES * 0.7;

const instanceSchema = z.object({
  id: z.string(),
  status: z.string(),
  resources: z.object({
    cpu: z.number(),
    memory: z.number(),
    disk: z.number(),
  }),
  public_ports: z.array(z.object({ port: z.number(), url: z.string() })),
  metadata: z.record(z.string(), z.string()).nullish(),
  network: z
    .union([z.string(), z.object({ allow: z.array(z.string()) })])
    .nullish(),
  created: z.number(),
});
type Instance = z.infer<typeof instanceSchema>;

const templateSchema = z.object({
  name: z.string(),
  status: z.string(),
  created: z.number(),
});
type Template = z.infer<typeof templateSchema>;

const execSchema = z.object({
  exit_code: z.number(),
  stdout: z.string(),
  stderr: z.string(),
});
const startedSchema = z.object({ pid: z.number() });
const portSchema = z.object({ port: z.number(), url: z.string() });

const failureSchema = z.object({
  error: z.union([
    z.string().transform((code) => ({ code, message: code })),
    z.object({ code: z.string(), message: z.string() }),
  ]),
});

const RESOURCES_BY_VCPUS: Record<number, { cpu: number; memory: number }> = {
  2: { cpu: 2, memory: 4 },
  4: { cpu: 4, memory: 8 },
  8: { cpu: 8, memory: 32 },
};

function normalizeState(status: string): SandboxState {
  switch (status) {
    case "running":
      return "running";
    case "stopped":
    case "sleeping":
      return "stopped";
    case "provisioning":
    case "starting":
    case "restarting":
    case "updating":
    case "waking":
    case "stopping":
      return "starting";
    case "failed":
      return "error";
    case "deleting":
    case "deleted":
      return "gone";
    default:
      return "unknown";
  }
}

function normalizeSnapshotStatus(status: string): SandboxSnapshotInfo["status"] {
  if (status === "ready") return "ready";
  return status === "failed" || status === "error" ? "error" : "pending";
}

function quote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

interface Reply {
  status: number;
  body: string;
}

function send(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: string | undefined,
  timeoutMs: number,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { method, headers, signal: AbortSignal.timeout(timeoutMs) },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    req.on("socket", (socket) => socket.setKeepAlive(true, 15_000));
    req.on("error", reject);
    req.end(body);
  });
}

function parseJson(body: string) {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

class Agent37Api {
  constructor(private readonly apiKey: string) {}

  async call<T>(
    method: string,
    path: string,
    schema: z.ZodType<T>,
    options: {
      body?: object;
      headers?: Record<string, string>;
      timeoutMs?: number;
      exec?: boolean;
    } = {},
  ): Promise<T> {
    const deadline = Date.now() + (options.timeoutMs ?? REQUEST_TIMEOUT_MS);
    const url = `${options.exec ? EXEC_API : API}${path}`;
    for (let attempt = 1; ; attempt += 1) {
      let failure: SandboxProviderError;
      let retry: boolean;
      try {
        const reply = await send(
          method,
          url,
          {
            ...(options.exec
              ? { "X-Agent37-Key": this.apiKey }
              : { Authorization: `Bearer ${this.apiKey}` }),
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
          : { code: "unknown", message: reply.body.slice(0, 300) };
        retry =
          reply.status === 429 ||
          (error.code === "try_again" && reply.status !== 504) ||
          error.code === "no_capacity" ||
          error.code === "capacity_unavailable";
        failure = new SandboxProviderError(
          `agent37 ${method} ${path} failed (${reply.status} ${error.code}): ${error.message}`,
          { httpStatus: reply.status, detail: `${error.code}: ${error.message}` },
        );
      } catch (error) {
        if (error instanceof z.ZodError) throw error;
        retry = method === "GET" || options.headers !== undefined;
        failure = new SandboxProviderError(
          `agent37 ${method} ${path} failed: ${errorMessage(error)}`,
          { detail: errorMessage(error) },
        );
      }
      const waitMs = Math.min(500 * 2 ** (attempt - 1), 5_000);
      if (!retry || Date.now() + waitMs >= deadline) throw failure;
      await sleep(waitMs);
    }
  }

  instance(id: string): Promise<Instance> {
    return this.call("GET", `/instances/${id}`, instanceSchema);
  }

  async template(name: string): Promise<Template | null> {
    try {
      return await this.call("GET", `/templates/${name}`, templateSchema);
    } catch (error) {
      if (error instanceof SandboxProviderError && error.httpStatus === 404) {
        return null;
      }
      throw error;
    }
  }
}

const WAIT_FOR_IMAGE_DOCKER = [
  "for i in $(seq 1 40); do [ -S /var/run/docker.sock ] && docker info >/dev/null 2>&1 && break; sleep 0.5; done",
  "chmod 666 /var/run/docker.sock 2>/dev/null || true",
];

const STOP_IMAGE_DESKTOP = [
  "pkill -f '^/bin/bash /usr/local/bin/agent37-entrypoint.sh'",
  "pkill -x Xtigervnc; pkill -x websockify; pkill -f '[w]ebsockify --web /usr/share/novnc'; pkill -x xfce4-session",
  "rm -f /tmp/xvnc.log /tmp/novnc.log /tmp/.X1-lock /tmp/.X11-unix/X1",
  "true",
];

const USE_LARGE_DISK = [
  `for d in /tmp /vercel /home/${USER}; do`,
  '  mountpoint -q "$d" && continue',
  `  mkdir -p "$d" "${DATA_DIR}$d"`,
  `  chown --reference="$d" "${DATA_DIR}$d" && chmod --reference="$d" "${DATA_DIR}$d"`,
  `  [ -e "${DATA_DIR}$d/.eva-moved" ] || { cp -a "$d/." "${DATA_DIR}$d/" && touch "${DATA_DIR}$d/.eva-moved"; } || exit 1`,
  `  mount --bind "${DATA_DIR}$d" "$d" || exit 1`,
  "done",
];

const START_SCRIPT = [
  ...WAIT_FOR_IMAGE_DOCKER,
  ...STOP_IMAGE_DESKTOP,
  ...USE_LARGE_DISK,
  `touch ${READY_FILE}`,
].join("\n");

const ENSURE_STARTED = `[ -e ${READY_FILE} ] || flock /run/eva-start.lock sh ${START_FILE} >&2 || exit 1`;

const FIRST_START_SCRIPT = [
  `id ${USER} >/dev/null 2>&1 || useradd -m -s /bin/bash ${USER}`,
  `echo '${USER} ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/eva && chmod 440 /etc/sudoers.d/eva`,
  `install -d -o ${USER} -g ${USER} /vercel /vercel/sandbox /tmp/repo`,
  `command -v npm >/dev/null 2>&1 || { curl -fsSL --retry 3 https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.gz | tar -xz -C /usr/local --strip-components=1 --no-same-owner && command -v npm >/dev/null; }`,
  `printf %s ${quote(START_SCRIPT)} > ${START_FILE}`,
].join(" && ");

class Agent37SandboxHandle implements SandboxHandle {
  readonly desktop: SandboxDesktop;
  readonly swapFilePath = SWAP_FILE;

  constructor(
    private instance: Instance,
    private readonly api: Agent37Api,
  ) {
    this.desktop = new XvncDesktop(this);
  }

  get git(): SandboxGit {
    return new ShellGit(this);
  }
  get id(): string {
    return toSandboxRef("agent37", this.instance.id);
  }
  get cpu(): number {
    return this.instance.resources.cpu;
  }
  get memory(): number {
    return this.instance.resources.memory * 1024;
  }
  get disk(): number {
    return this.instance.resources.disk;
  }
  get state(): SandboxState {
    return normalizeState(this.instance.status);
  }
  get errorReason(): string | null {
    return null;
  }

  async classifyForReconcile(): Promise<"alive" | "dead" | "transient"> {
    switch (this.state) {
      case "running":
        return "alive";
      case "stopped":
      case "error":
      case "gone":
        return "dead";
      default:
        return "transient";
    }
  }

  private async runAsRoot(
    script: string,
    timeoutSeconds: number,
  ): Promise<SandboxExecResult> {
    const result = await this.api.call(
      "POST",
      `/instances/${this.instance.id}/exec`,
      execSchema,
      {
        exec: true,
        body: { command: script, user: "root", name: randomUUID() },
        headers: {},
        timeoutMs: timeoutSeconds * 1000 + EXEC_GRACE_MS,
      },
    );
    return {
      exitCode: result.exit_code,
      output: result.stdout + result.stderr,
    };
  }

  private shell(cmd: string, opts?: SandboxExecOptions): string {
    const script = [
      ...Object.entries(opts?.env ?? {}).map(
        ([key, value]) => `export ${key}=${quote(value)}`,
      ),
      `cd ${quote(opts?.cwd ?? "/vercel/sandbox")} || exit 1`,
      "exec 2>&1",
      `${EVA_ENV_SOURCE_CMD}; ${cmd}`,
    ].join("\n");
    return `sudo -H -u ${opts?.sudo ? "root" : USER} bash -lc ${quote(script)}`;
  }

  async exec(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    const seconds = opts?.timeoutSeconds ?? DEFAULT_EXEC_SECONDS;
    return await this.runAsRoot(
      `${ENSURE_STARTED}; timeout -k 5 ${seconds} ${this.shell(cmd, opts)} </dev/null`,
      seconds,
    );
  }

  async execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void> {
    await this.api.call(
      "POST",
      `/instances/${this.instance.id}/exec`,
      startedSchema,
      {
        exec: true,
        body: {
          command: `${ENSURE_STARTED}; ${this.shell(cmd, opts)} </dev/null >/dev/null 2>&1`,
          user: "root",
          background: true,
          name: randomUUID(),
        },
        headers: {},
      },
    );
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const encoded = Buffer.from(content).toString("base64");
    const target = quote(path);
    const partial = quote(`${path}.eva-${randomBytes(4).toString("hex")}`);
    const folder = `"$(dirname ${target})"`;
    const chunks = encoded.match(new RegExp(`.{1,${WRITE_CHUNK_CHARS}}`, "g"));
    let first = true;
    for (const chunk of chunks ?? [""]) {
      const result = await this.runAsRoot(
        [
          ...(first
            ? [
                ENSURE_STARTED,
                `[ -d ${folder} ] || sudo -u ${USER} mkdir -p ${folder} 2>/dev/null || mkdir -p ${folder}`,
              ]
            : []),
          `printf %s ${quote(chunk)} | base64 -d ${first ? ">" : ">>"} ${partial}`,
        ].join("\n"),
        60,
      );
      if (result.exitCode !== 0) {
        throw new Error(
          `agent37 writeFile ${path} failed: ${result.output.slice(-500)}`,
        );
      }
      first = false;
    }
    const moved = await this.runAsRoot(
      `[ -e ${target} ] && chmod --reference=${target} ${partial}; chown ${USER}: ${partial} && mv -f ${partial} ${target}`,
      30,
    );
    if (moved.exitCode !== 0) {
      throw new Error(
        `agent37 writeFile ${path} failed: ${moved.output.slice(-500)}`,
      );
    }
  }

  async waitFor(state: SandboxState, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      await this.refresh();
      if (this.state === state) return;
      if (
        this.state === "error" ||
        this.state === "gone" ||
        Date.now() > deadline
      ) {
        throw new SandboxProviderError(
          `agent37: sandbox ${this.id} is ${this.instance.status}, expected ${state}`,
          { detail: this.instance.status },
        );
      }
      await sleep(POLL_MS);
    }
  }

  async prepare(script: string): Promise<void> {
    const result = await this.runAsRoot(script, 60);
    if (result.exitCode !== 0) {
      throw new Error(
        `agent37 set-up failed on ${this.id}: ${result.output.slice(-500)}`,
      );
    }
  }

  private async applyNetworkPolicy(): Promise<void> {
    const policy = sandboxNetworkPolicy(this.instance.metadata ?? undefined);
    if (!policy) return;
    await this.api.call(
      "PATCH",
      `/instances/${this.instance.id}`,
      z.object({ id: z.string() }),
      { body: { network: { allow: policy.allow } } },
    );
  }

  async start(
    timeoutSeconds: number,
    opts?: { resumeAfterStop?: boolean },
  ): Promise<void> {
    const deadline = Date.now() + timeoutSeconds * 1000;
    await this.refresh();
    if (this.state === "running") return;
    if (this.instance.status === "stopping") {
      await this.waitFor("stopped", deadline - Date.now());
      if (!opts?.resumeAfterStop) {
        throw new Error(
          `agent37 start: sandbox ${this.id} was stopped while a start was in progress`,
        );
      }
    }
    if (this.state === "stopped") {
      await this.applyNetworkPolicy();
      await this.api.call(
        "POST",
        `/instances/${this.instance.id}/start`,
        z.object({ id: z.string() }),
        { timeoutMs: Math.max(1_000, deadline - Date.now()) },
      );
    }
    await this.waitFor("running", Math.max(1_000, deadline - Date.now()));
    await this.prepare(ENSURE_STARTED);
  }

  async stop(): Promise<void> {
    await this.refresh();
    if (this.state === "stopped" && this.instance.status !== "sleeping") return;
    if (this.instance.status !== "stopping") {
      await this.api.call(
        "POST",
        `/instances/${this.instance.id}/stop`,
        z.object({ id: z.string() }),
        { timeoutMs: STOP_TIMEOUT_MS },
      );
    }
    await this.waitFor("stopped", STOP_TIMEOUT_MS);
  }

  async archive(): Promise<void> {
    await this.stop();
  }

  async extendTimeout(): Promise<void> {}

  async delete(): Promise<void> {
    try {
      await this.api.call(
        "DELETE",
        `/instances/${this.instance.id}`,
        z.object({}),
      );
    } catch (error) {
      if (error instanceof SandboxProviderError && error.httpStatus === 404) {
        return;
      }
      console.warn(`[agent37] delete failed ${this.id}: ${errorMessage(error)}`);
    }
  }

  async refresh(): Promise<void> {
    this.instance = await this.api.instance(this.instance.id);
  }

  async previewUrl(port: number): Promise<PreviewUrl> {
    const known = this.instance.public_ports.find((row) => row.port === port);
    if (known) return { url: known.url, port };
    await this.refresh();
    const current = this.instance.public_ports.find((row) => row.port === port);
    if (current) return { url: current.url, port };
    const { url } = await this.api.call(
      "POST",
      `/instances/${this.instance.id}/public-ports`,
      portSchema,
      { body: { port } },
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
          `[agent37] prune before snapshot failed on ${this.id} (continuing): ${errorMessage(error)}`,
        );
      }
    }
    await this.runAsRoot("sync", 60);
    const name = snapshotName();
    console.log(
      `[agent37] snapshot ${name} of ${this.id} for ${params.name ?? "unnamed"}`,
    );
    await this.api.call(
      "POST",
      `/instances/${this.instance.id}/snapshot`,
      z.object({ name: z.string() }),
      { body: { name }, timeoutMs: 120_000 },
    );
    return { snapshotId: toSandboxRef("agent37", name) };
  }
}

function snapshotPrefix(): string {
  return `${SNAPSHOT_PREFIX}${resolveConvexDeploymentSlug() ?? "local"}-`;
}

function snapshotName(): string {
  return `${snapshotPrefix()}${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
}

class Agent37SandboxClient implements SandboxClient {
  readonly kind = "agent37";
  readonly accountKey: string;
  private readonly api: Agent37Api;

  constructor(
    apiKey: string,
    private readonly vcpus: number,
  ) {
    this.api = new Agent37Api(apiKey);
    this.accountKey = `agent37:${createHash("sha256").update(apiKey).digest("hex").slice(0, 16)}`;
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    const labels = params.lifecycle.labels;
    const vcpus = params.vcpus ?? this.vcpus;
    const resources = RESOURCES_BY_VCPUS[vcpus];
    if (!resources) throw new Error(`agent37 has no ${vcpus} vCPU size`);
    const metadata = { ...labels, [EVA_MARKER]: "true" };
    const policy = sandboxNetworkPolicy(labels);
    const snapshot =
      params.snapshot && fromSandboxRef("agent37", params.snapshot);
    if (snapshot) {
      const template = await this.api.template(snapshot);
      if (!template || normalizeSnapshotStatus(template.status) === "error") {
        throw new SandboxSnapshotMissingError(snapshot);
      }
    }
    const network = policy ? { network: { allow: policy.allow } } : {};
    const created = params.forkFrom
      ? await this.create201(
          `/instances/${fromSandboxRef("agent37", params.forkFrom)}/fork`,
          { resources, metadata },
        )
      : await this.create201("/instances", {
          template: snapshot ?? TEMPLATE,
          type: "vm",
          resources: snapshot ? resources : { ...resources, disk: DISK_GB },
          metadata,
          auto_sleep: false,
          auto_wake: false,
          public_ports: (params.ports ?? DEFAULT_EXPOSED_PORTS).map((port) => ({
            port,
          })),
          ...network,
        });
    const handle = new Agent37SandboxHandle(created, this.api);
    try {
      if (params.forkFrom && policy) {
        await this.api.call(
          "PATCH",
          `/instances/${created.id}`,
          z.object({ id: z.string() }),
          { body: network },
        );
      }
      await handle.waitFor("running", CREATE_TIMEOUT_MS);
      await handle.prepare(FIRST_START_SCRIPT);
      await handle.prepare(ENSURE_STARTED);
    } catch (error) {
      await handle.delete();
      throw error;
    }
    console.log(
      `[agent37] created sandbox=${handle.id} vcpus=${vcpus} forkFrom=${params.forkFrom ?? "none"} sourceSnapshot=${params.snapshot ?? "none"}`,
    );
    return handle;
  }

  private create201(path: string, body: object): Promise<Instance> {
    return this.api.call("POST", path, instanceSchema, {
      body,
      headers: { "Idempotency-Key": randomUUID() },
      timeoutMs: CREATE_TIMEOUT_MS,
    });
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    const instance = await this.api.instance(
      fromSandboxRef("agent37", sandboxId),
    );
    const owner = foreignSandboxDeployment(instance.metadata ?? undefined);
    if (owner !== null) {
      const detail = `sandbox ${sandboxId} belongs to Convex deployment ${owner}`;
      throw new SandboxProviderError(detail, { httpStatus: 404, detail });
    }
    return new Agent37SandboxHandle(instance, this.api);
  }

  async getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null> {
    const template = await this.api
      .template(fromSandboxRef("agent37", ref))
      .catch(() => null);
    return (
      template && {
        id: ref,
        status: normalizeSnapshotStatus(template.status),
        errorReason: null,
        raw: template.status,
      }
    );
  }

  async deleteSnapshot(ref: string): Promise<boolean> {
    try {
      await this.deleteTemplate(ref);
      return true;
    } catch {
      return false;
    }
  }

  async deleteReadySnapshot(ref: string): Promise<boolean> {
    const template = await this.api.template(fromSandboxRef("agent37", ref));
    if (!template || normalizeSnapshotStatus(template.status) !== "ready") {
      return false;
    }
    await this.deleteTemplate(ref);
    return true;
  }

  private async deleteTemplate(ref: string): Promise<void> {
    await this.api.call(
      "DELETE",
      `/templates/${fromSandboxRef("agent37", ref)}`,
      z.object({}),
    );
  }

  private async evaInstances(): Promise<Instance[]> {
    const { data } = await this.api.call(
      "GET",
      "/instances",
      z.object({ data: z.array(instanceSchema) }),
    );
    return data.filter((row) => row.metadata?.[EVA_MARKER] === "true");
  }

  async *list(): AsyncGenerator<SandboxListing> {
    for (const instance of await this.evaInstances()) {
      yield {
        id: toSandboxRef("agent37", instance.id),
        state: normalizeState(instance.status),
        labels: instance.metadata ?? undefined,
        stateChangedAt: instance.created * 1000,
        currentSnapshotId: undefined,
      };
    }
  }

  async *listSnapshots(): AsyncGenerator<SandboxSnapshotListing> {
    const { data } = await this.api.call(
      "GET",
      "/templates",
      z.object({
        data: z.array(
          z.object({
            name: z.string(),
            status: z.string().nullish(),
            created: z.number().nullish(),
          }),
        ),
      }),
    );
    const prefix = snapshotPrefix();
    for (const template of data) {
      if (!template.name.startsWith(prefix)) continue;
      yield {
        id: toSandboxRef("agent37", template.name),
        status: normalizeSnapshotStatus(template.status ?? ""),
        lastUsedAt: (template.created ?? 0) * 1000,
      };
    }
  }

  async *auditPolicies(deployment: string): AsyncGenerator<SandboxPolicyAudit> {
    for (const instance of await this.evaInstances()) {
      const tags = instance.metadata ?? undefined;
      if (tags?.[SANDBOX_TAG.deployment] !== deployment) continue;
      const expected = sandboxNetworkPolicy(tags);
      const actual =
        typeof instance.network === "object" && instance.network
          ? [...instance.network.allow].sort().join()
          : null;
      yield {
        sandboxId: toSandboxRef("agent37", instance.id),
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
 * Agent37 virtual machines behind Eva's provider contract. How it differs from
 * Vercel, from the live trial in `scripts/agent37-sandbox-spike`:
 *
 * - It never stops a sandbox by itself, so there is no time limit to extend.
 * - Commands go through `https.request`: `fetch` gives up on a quiet reply
 *   after 300 s. `try_again` and a full host mean that nothing ran, so those
 *   calls repeat until their time limit.
 * - The image runs its own Docker and desktop. Eva keeps the first and
 *   replaces the second.
 * - The disk that an instance asks for is mounted on `/root`; the root file
 *   system has 10 GB. The folders that grow are bind-mounted from `/root` at
 *   every start, also when the host restarted the instance by itself.
 * - The image's Node has no `npm`, so the first start installs Eva's own.
 * - Commands run as the user and home that Eva's shared scripts know from
 *   Vercel. The image default is root.
 * - A sweep sees only sandboxes that carry Eva's marker and snapshots that
 *   carry this deployment's prefix, so nothing else in the account is touched.
 */
export function createAgent37Client(
  apiKey: string,
  vcpus: number,
): SandboxClient {
  return new Agent37SandboxClient(apiKey, vcpus);
}
