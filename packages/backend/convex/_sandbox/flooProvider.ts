"use node";

import { z } from "zod";
import { SandboxProviderError } from "./provider";
import type {
  CreateSnapshotParams,
  PreviewUrl,
  SandboxClient,
  SandboxCreateParams,
  SandboxExecOptions,
  SandboxExecResult,
  SandboxGit,
  SandboxHandle,
  SandboxProviderKind,
  SandboxSnapshotInfo,
  SandboxState,
} from "./provider";

export interface FlooCredentials {
  apiKey: string;
  orgId?: string;
}

/**
 * Floo sandbox provider.
 *
 * Floo (https://getfloo.com) runs isolated code-execution sandboxes whose
 * files persist in a workspace while a micro-VM attaches only while a
 * command runs. There is no TypeScript SDK yet, so this talks to the same
 * wire protocol the published Python SDK (`floo-sandbox` on PyPI) uses:
 * one POST per call to `https://api.getfloo.com/v1/sandbox/<call>`, signed
 * with `Authorization: Bearer <Floo API key>` and a `Floo-Sandbox-Wire: 1`
 * header. A message body is one line of JSON arguments followed by raw
 * payload bytes (file content in, command output out); the answer has the
 * same shape, with an `error` field instead of a result on failure.
 *
 * Mapping onto eva's provider contract, and where Floo differs from Vercel:
 * - `stop`/`archive` pause the sandbox (its machine is written down and can
 *   `resume`); `delete` terminates it. Persistent sandboxes are created
 *   with no lifetime cap, so `extendTimeout` is a no-op.
 * - `createSnapshot` keeps the sandbox's files as a Floo image and returns
 *   the image id; `create({ snapshot })` boots from that image, and
 *   `forkFrom` snapshots the source sandbox's files first. Floo has no
 *   snapshot lookup or delete call, so `getSnapshot` reports the ref as
 *   ready (a bad ref fails at create time) and `deleteSnapshot` returns
 *   false; snapshot images expire on their TTL instead.
 * - Preview URLs come from Floo tunnels for the ports requested at create
 *   time, so a port that was not requested has no URL.
 * - Persistent named volumes (`mounts`) and the desktop capability are not
 *   wired up: mounts throw rather than silently dropping the volume, and
 *   `desktop` is left undefined, which callers already handle.
 * - Floo's largest sandbox is 4 vCPUs / 4 GiB, so larger eva sizes are
 *   capped at that.
 */

const FLOO_API_URL = "https://api.getfloo.com";
const FLOO_APP_NAME = "eva";
const MAX_PORTS = 8;
const MAX_VCPUS = 4;
const MAX_MEMORY_MIB = 4096;
const OUTPUT_WAIT_SECONDS = 20;
const IMAGE_BUILD_POLL_MS = 2_000;
const SNAPSHOT_TTL_SECONDS = 30 * 24 * 60 * 60;

const DEFAULT_DOCKERFILE = [
  "FROM debian:trixie-slim",
  "RUN apt-get update && apt-get install -y --no-install-recommends bash ca-certificates curl git procps sudo tmux && rm -rf /var/lib/apt/lists/*",
].join("\n");

const flooAnswerSchema = z.looseObject({
  error: z
    .looseObject({
      raised: z.string().optional(),
      message: z.string().optional(),
    })
    .optional(),
  app_id: z.string().optional(),
  sandbox_id: z.string().optional(),
  image_id: z.string().optional(),
  process_id: z.string().optional(),
  built: z.boolean().optional(),
  ended: z.boolean().optional(),
  returncode: z.number().nullable().optional(),
  exit_code: z.number().nullable().optional(),
  after: z.number().optional(),
  chunks: z.array(z.tuple([z.number(), z.number()])).optional(),
  tunnels: z
    .record(z.string(), z.looseObject({ host: z.string(), port: z.number() }))
    .optional(),
});

type FlooFields = z.infer<typeof flooAnswerSchema>;
type Fields = Record<string, string | number | boolean | null | object>;

interface FlooAnswer {
  fields: FlooFields;
  payload: Uint8Array;
}

function required(value: string | undefined, name: string): string {
  if (value === undefined) {
    throw new SandboxProviderError(`floo answer missing ${name}`, {
      detail: `missing ${name}`,
    });
  }
  return value;
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

class FlooApi {
  constructor(private readonly creds: FlooCredentials) {}

  async call(
    name: string,
    args: Fields,
    payload?: Uint8Array,
  ): Promise<FlooAnswer> {
    const header = new TextEncoder().encode(`${JSON.stringify(args)}\n`);
    const body = new Uint8Array(header.length + (payload?.length ?? 0));
    body.set(header);
    if (payload) body.set(payload, header.length);

    let response: Response;
    try {
      response = await fetch(`${FLOO_API_URL}/v1/sandbox/${name}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.creds.apiKey}`,
          "Content-Type": "application/octet-stream",
          "Floo-Sandbox-Wire": "1",
          ...(this.creds.orgId ? { "X-Floo-Org-Id": this.creds.orgId } : {}),
        },
        body,
      });
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new SandboxProviderError(`floo ${name} unreachable: ${detail}`, {
        detail,
      });
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    const newline = bytes.indexOf(0x0a);
    const line = new TextDecoder().decode(
      newline === -1 ? bytes : bytes.slice(0, newline),
    );
    const result = flooAnswerSchema.safeParse(
      (() => {
        try {
          return JSON.parse(line);
        } catch {
          return undefined;
        }
      })(),
    );
    if (!response.ok || !result.success) {
      const detail = line.slice(0, 500);
      throw new SandboxProviderError(
        `floo ${name} failed with status ${response.status}: ${detail}`,
        { httpStatus: response.status, detail },
      );
    }
    const fields = result.data;
    if (fields.error) {
      const raised = fields.error.raised ?? "Error";
      const message = fields.error.message ?? JSON.stringify(fields.error);
      const detail = `${raised}: ${message}`;
      throw new SandboxProviderError(`floo ${name} failed: ${detail}`, {
        httpStatus: raised === "NotFoundError" ? 404 : undefined,
        detail,
      });
    }
    return {
      fields,
      payload: newline === -1 ? new Uint8Array() : bytes.slice(newline + 1),
    };
  }
}

class FlooGit implements SandboxGit {
  constructor(private readonly handle: FlooSandboxHandle) {}

  private async sh(cmd: string): Promise<string> {
    const result = await this.handle.exec(cmd);
    if (result.exitCode !== 0) {
      throw new Error(
        `git shell failed (exit ${result.exitCode}): ${cmd}\n${result.output.slice(-2000)}`,
      );
    }
    return result.output;
  }

  async branches(workspaceDir: string): Promise<{ branches: string[] }> {
    const out = await this.sh(
      `cd ${shellQuote(workspaceDir)} && git branch --format='%(refname:short)'`,
    );
    return {
      branches: out
        .split("\n")
        .map((b) => b.trim())
        .filter((b) => b.length > 0),
    };
  }

  async clone(
    url: string,
    dest: string,
    authUser: string,
    authToken: string,
  ): Promise<void> {
    const authed = url.startsWith("https://")
      ? url.replace("https://", `https://${authUser}:${authToken}@`)
      : url;
    await this.sh(`git clone ${shellQuote(authed)} ${shellQuote(dest)}`);
  }

  async checkoutBranch(
    workspaceDir: string,
    branchName: string,
  ): Promise<void> {
    await this.sh(
      `cd ${shellQuote(workspaceDir)} && git checkout ${shellQuote(branchName)}`,
    );
  }
}

class FlooSandboxHandle implements SandboxHandle {
  private currentState: SandboxState = "running";

  constructor(
    private readonly api: FlooApi,
    readonly id: string,
    readonly cpu?: number,
  ) {}

  get git(): SandboxGit {
    return new FlooGit(this);
  }

  get state(): SandboxState {
    return this.currentState;
  }

  get errorReason(): string | null {
    return null;
  }

  private async exitCode(): Promise<number | null> {
    const { fields } = await this.api.call("wait", {
      sandbox_id: this.id,
      seconds: 0,
    });
    return fields.exit_code ?? null;
  }

  async classifyForReconcile(): Promise<"alive" | "dead" | "transient"> {
    try {
      return (await this.exitCode()) === null ? "alive" : "dead";
    } catch (e) {
      if (e instanceof SandboxProviderError && e.httpStatus === 404) {
        return "dead";
      }
      return "transient";
    }
  }

  async exec(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    const started = await this.api.call("run", {
      sandbox_id: this.id,
      args: ["bash", "-lc", opts?.sudo ? `sudo -n ${cmd}` : cmd],
      workdir: opts?.cwd ?? null,
      env: opts?.env ?? {},
      timeout: opts?.timeoutSeconds ?? null,
    });
    const processId = required(started.fields.process_id, "process_id");
    let answer = started;
    let taken = 0;
    const output: string[] = [];
    for (;;) {
      const chunks = answer.fields.chunks ?? [];
      let offset = 0;
      for (const [, size] of chunks) {
        if (size >= 0) {
          output.push(
            new TextDecoder().decode(
              answer.payload.slice(offset, offset + size),
            ),
          );
          offset += size;
        }
      }
      taken = (answer.fields.after ?? taken) + chunks.length;
      if (answer.fields.ended === true) {
        return {
          exitCode: answer.fields.returncode ?? 1,
          output: output.join(""),
        };
      }
      answer = await this.api.call("output", {
        sandbox_id: this.id,
        process_id: processId,
        after: taken,
        seconds: OUTPUT_WAIT_SECONDS,
      });
    }
  }

  async execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void> {
    await this.api.call("run", {
      sandbox_id: this.id,
      args: ["bash", "-lc", opts?.sudo ? `sudo -n ${cmd}` : cmd],
      workdir: opts?.cwd ?? null,
      env: opts?.env ?? {},
      timeout: opts?.timeoutSeconds ?? null,
    });
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const payload =
      typeof content === "string" ? new TextEncoder().encode(content) : content;
    await this.api.call(
      "write",
      { sandbox_id: this.id, path, mode: null },
      payload,
    );
  }

  async start(): Promise<void> {
    if (this.currentState === "running") return;
    await this.api.call("resume", { sandbox_id: this.id });
    this.currentState = "running";
  }

  async stop(): Promise<void> {
    await this.api.call("pause", { sandbox_id: this.id });
    this.currentState = "stopped";
  }

  async archive(): Promise<void> {
    await this.api.call("pause", { sandbox_id: this.id });
    this.currentState = "archived";
  }

  async extendTimeout(): Promise<void> {
    // Persistent Floo sandboxes are created with no lifetime cap, and an
    // ephemeral one's lifetime cannot be extended after create.
  }

  async delete(): Promise<void> {
    // Snapshot images are kept (they expire on their TTL), which covers
    // preserveSnapshotIds without extra work.
    await this.api.call("terminate", { sandbox_id: this.id });
    this.currentState = "gone";
  }

  async refresh(): Promise<void> {
    try {
      this.currentState =
        (await this.exitCode()) === null ? "running" : "stopped";
    } catch (e) {
      if (e instanceof SandboxProviderError && e.httpStatus === 404) {
        this.currentState = "gone";
        return;
      }
      throw e;
    }
  }

  async previewUrl(port: number): Promise<PreviewUrl> {
    const { fields } = await this.api.call("tunnels", {
      sandbox_id: this.id,
    });
    const tunnel = fields.tunnels?.[String(port)];
    if (!tunnel) {
      throw new Error(
        `floo sandbox ${this.id} has no tunnel for port ${port}; request the port at create time`,
      );
    }
    const suffix = tunnel.port === 443 ? "" : `:${tunnel.port}`;
    return { url: `https://${tunnel.host}${suffix}`, port };
  }

  async createSnapshot(
    _params: CreateSnapshotParams,
  ): Promise<{ snapshotId: string }> {
    const { fields } = await this.api.call("snapshot", {
      sandbox_id: this.id,
      ttl: SNAPSHOT_TTL_SECONDS,
    });
    return { snapshotId: required(fields.image_id, "image_id") };
  }
}

class FlooSandboxClient implements SandboxClient {
  readonly kind: SandboxProviderKind = "floo";
  private readonly api: FlooApi;

  constructor(
    creds: FlooCredentials,
    private readonly vcpus: number,
  ) {
    this.api = new FlooApi(creds);
  }

  private async ensureImageBuilt(dockerfile: string): Promise<void> {
    for (;;) {
      const { fields } = await this.api.call("image", {
        dockerfile,
        seconds: OUTPUT_WAIT_SECONDS,
      });
      if (fields.built === true) return;
      await new Promise<void>((resolve) =>
        setTimeout(resolve, IMAGE_BUILD_POLL_MS),
      );
    }
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    if (params.mounts && params.mounts.length > 0) {
      throw new SandboxProviderError(
        "floo provider does not support persistent volume mounts yet",
        { detail: "mounts are not wired up for the floo provider" },
      );
    }
    const { fields: appFields } = await this.api.call("app", {
      name: FLOO_APP_NAME,
      create_if_missing: true,
    });
    const appId = required(appFields.app_id, "app_id");

    let imageId = params.snapshot;
    if (!imageId && params.forkFrom) {
      const { fields } = await this.api.call("snapshot", {
        sandbox_id: params.forkFrom,
        ttl: SNAPSHOT_TTL_SECONDS,
      });
      imageId = required(fields.image_id, "image_id");
    }
    const dockerfile = params.image
      ? `FROM ${params.image}`
      : DEFAULT_DOCKERFILE;
    if (!imageId) {
      await this.ensureImageBuilt(dockerfile);
    }

    const ephemeral = params.lifecycle.ephemeral === true;
    const vcpus = Math.min(params.vcpus ?? this.vcpus, MAX_VCPUS);
    const { fields } = await this.api.call("create", {
      app_id: appId,
      timeout: ephemeral
        ? Math.max(params.lifecycle.autoStopMinutes, 1) * 60
        : null,
      ...(imageId ? { image_id: imageId } : { dockerfile }),
      ...(Object.keys(params.envVars).length > 0
        ? { env: params.envVars }
        : {}),
      ...(ephemeral ? {} : { persistent: true, enable_snapshot: true }),
      ...(params.ports && params.ports.length > 0
        ? { ports: params.ports.slice(0, MAX_PORTS) }
        : {}),
      cpu: [Math.max(0.25, vcpus / 4), vcpus],
      memory: [MAX_MEMORY_MIB, MAX_MEMORY_MIB],
    });
    const sandboxId = required(fields.sandbox_id, "sandbox_id");

    if (params.lifecycle.labels) {
      await this.api
        .call("set_tags", {
          sandbox_id: sandboxId,
          tags: params.lifecycle.labels,
        })
        .catch(() => undefined);
    }
    if (!imageId && !params.forkFrom) {
      await this.api
        .call("mkdir", {
          sandbox_id: sandboxId,
          path: "/tmp/repo",
          parents: true,
        })
        .catch(() => undefined);
    }
    return new FlooSandboxHandle(this.api, sandboxId, vcpus);
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    await this.api.call("session", { sandbox_id: sandboxId });
    const handle = new FlooSandboxHandle(this.api, sandboxId);
    await handle.refresh();
    return handle;
  }

  async getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null> {
    if (!ref) return null;
    return { id: ref, status: "ready", errorReason: null, raw: "floo-image" };
  }

  async deleteSnapshot(): Promise<boolean> {
    return false;
  }
}

/** Constructs a Floo-backed {@link SandboxClient} from API-key credentials. */
export function createFlooClient(
  creds: FlooCredentials,
  vcpus: number,
): SandboxClient {
  return new FlooSandboxClient(creds, vcpus);
}
