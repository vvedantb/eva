"use node";

import { randomBytes } from "node:crypto";
import {
  COMPUTER_CONTAINER_LABEL,
  type ComputerContainer,
  type ComputerReply,
  type ComputerRequest,
} from "@eva/shared/computerProtocol";
import { OWN_FOLDER_CONTAINER_PREFIX } from "@eva/shared/ownFolder";
import { sandboxNetworkPolicy } from "./networkPolicy";
import {
  SandboxProviderError,
  type ComputerTransport,
  type PreviewUrl,
  type SandboxClient,
  type SandboxCreateParams,
  type SandboxDesktop,
  type SandboxExecOptions,
  type SandboxExecResult,
  type SandboxGit,
  type SandboxHandle,
  type SandboxListing,
  type SandboxPolicyAudit,
  type SandboxSnapshotInfo,
  type SandboxSnapshotListing,
  type SandboxState,
  type SandboxTerminal,
} from "./provider";
import { fromSandboxRef, toSandboxRef } from "./sandboxRef";
import { SANDBOX_USER, asSandboxUser, shellQuote } from "./sandboxShell";
import { ShellGit } from "./shellGit";
import { foreignSandboxDeployment } from "./tags";
import { openServerTerminal } from "./terminalServer";
import { XvncDesktop } from "./xvncDesktop";

const CREATE_TIMEOUT_MS = 9 * 60_000;
const CONTROL_TIMEOUT_MS = 90_000;
const TUNNEL_TIMEOUT_MS = 60_000;
const DEFAULT_EXEC_SECONDS = 540;
const EXEC_GRACE_MS = 15_000;
const WRITE_CHUNK_BYTES = 480_000;
const DEFAULT_VCPUS = 4;

interface Place {
  computerId: string;
  name: string;
}

function toRef({ computerId, name }: Place): string {
  return toSandboxRef("computer", `${computerId}_${name}`);
}

function placeOf(ref: string): Place {
  const [computerId, name, ...rest] = fromSandboxRef("computer", ref).split("_");
  if (!computerId || !name || rest.length > 0) {
    throw new Error(`${ref} is malformed`);
  }
  return { computerId, name };
}

class ComputerSandboxHandle implements SandboxHandle {
  readonly desktop: SandboxDesktop;
  readonly disk = undefined;
  readonly errorReason = null;
  private container: ComputerContainer | null = null;

  constructor(
    private readonly place: Place,
    private readonly transport: ComputerTransport,
  ) {
    this.desktop = new XvncDesktop(this);
  }

  get id(): string {
    return toRef(this.place);
  }
  get git(): SandboxGit {
    return new ShellGit(this);
  }
  get cpu(): number | undefined {
    return this.container?.vcpus;
  }
  get memory(): number | undefined {
    return this.container?.memoryMb;
  }
  get labels(): Record<string, string> | undefined {
    return this.container?.labels;
  }
  get state(): SandboxState {
    if (!this.container) return "unknown";
    return this.container.running ? "running" : "stopped";
  }

  async send(
    request: ComputerRequest,
    timeoutMs: number,
  ): Promise<ComputerReply> {
    const reply = await this.transport.send(
      this.place.computerId,
      request,
      timeoutMs,
    );
    if (reply.kind === "gone") {
      const detail = `sandbox ${this.id} does not exist`;
      throw new SandboxProviderError(detail, { httpStatus: 404, detail });
    }
    return reply;
  }

  private async control(
    op: "inspect" | "start" | "stop",
    timeoutMs = CONTROL_TIMEOUT_MS,
  ): Promise<void> {
    const reply = await this.send({ op, name: this.place.name }, timeoutMs);
    if (reply.kind === "container") this.container = reply.container;
  }

  async create(
    params: Omit<Extract<ComputerRequest, { op: "create" }>, "op" | "name">,
  ): Promise<void> {
    const reply = await this.send(
      { op: "create", name: this.place.name, ...params },
      CREATE_TIMEOUT_MS,
    );
    if (reply.kind === "container") this.container = reply.container;
  }

  async refresh(): Promise<void> {
    await this.control("inspect");
  }

  async classifyForReconcile(): Promise<"alive" | "dead" | "transient"> {
    if (!this.container) return "transient";
    return this.container.running ? "alive" : "dead";
  }

  private async runAsRoot(
    script: string,
    timeoutSeconds: number,
  ): Promise<SandboxExecResult> {
    const reply = await this.send(
      {
        op: "exec",
        name: this.place.name,
        script,
        timeoutSeconds,
        detached: false,
      },
      timeoutSeconds * 1000 + EXEC_GRACE_MS,
    );
    if (reply.kind !== "exec") throw new Error("Unexpected answer to a command");
    return { exitCode: reply.exitCode, output: reply.output };
  }

  async exec(
    cmd: string,
    opts?: SandboxExecOptions,
  ): Promise<SandboxExecResult> {
    return await this.runAsRoot(
      asSandboxUser(cmd, opts),
      opts?.timeoutSeconds ?? DEFAULT_EXEC_SECONDS,
    );
  }

  async execDetached(cmd: string, opts?: SandboxExecOptions): Promise<void> {
    await this.send(
      {
        op: "exec",
        name: this.place.name,
        script: `${asSandboxUser(cmd, opts)} </dev/null >/dev/null 2>&1`,
        timeoutSeconds: 0,
        detached: true,
      },
      CONTROL_TIMEOUT_MS,
    );
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const bytes = Buffer.from(content);
    const partial = `/tmp/.eva-write-${randomBytes(6).toString("hex")}`;
    for (let at = 0; at === 0 || at < bytes.length; at += WRITE_CHUNK_BYTES) {
      await this.send(
        {
          op: "append",
          name: this.place.name,
          path: partial,
          base64: bytes.subarray(at, at + WRITE_CHUNK_BYTES).toString("base64"),
        },
        CONTROL_TIMEOUT_MS,
      );
    }
    const target = shellQuote(path);
    const folder = `"$(dirname ${target})"`;
    const moved = await this.runAsRoot(
      [
        `[ -d ${folder} ] || sudo -u ${SANDBOX_USER} mkdir -p ${folder} 2>/dev/null || mkdir -p ${folder} || exit 1`,
        `chmod 644 ${partial}; [ -e ${target} ] && chmod --reference=${target} ${partial}`,
        `chown ${SANDBOX_USER}: ${partial} && mv -f ${partial} ${target}`,
      ].join("\n"),
      30,
    );
    if (moved.exitCode !== 0) {
      throw new Error(
        `computer writeFile ${path} failed: ${moved.output.slice(-500)}`,
      );
    }
  }

  async start(timeoutSeconds: number): Promise<void> {
    await this.control("start", timeoutSeconds * 1000);
  }

  async stop(): Promise<void> {
    await this.control("stop");
  }

  async archive(): Promise<void> {
    await this.stop();
  }

  async extendTimeout(): Promise<void> {}

  async delete(): Promise<void> {
    await this.transport.send(
      this.place.computerId,
      { op: "remove", name: this.place.name },
      CONTROL_TIMEOUT_MS,
    );
    await this.transport.dropHosts(this.place.computerId, this.place.name);
  }

  async previewUrl(port: number): Promise<PreviewUrl> {
    const { computerId, name } = this.place;
    const host = await this.transport.lastingHost(computerId, name, port);
    const reply = await this.send(
      { op: "tunnel", name, port, ...(host ? { host } : {}) },
      TUNNEL_TIMEOUT_MS,
    );
    if (reply.kind !== "tunnel") throw new Error("Unexpected answer to a tunnel");
    return { url: reply.url, port };
  }

  async openTerminal(): Promise<SandboxTerminal> {
    return await openServerTerminal(this);
  }

  async createSnapshot(): Promise<{ snapshotId: string }> {
    throw new Error("Snapshots do not exist on a computer");
  }
}

/**
 * Sandboxes in containers on a person's own computer. The computer connects
 * out to Eva and answers encrypted commands (`_computers/transport.ts`); the
 * other side is `computer-runner/`. How it differs from a cloud provider:
 *
 * - It has no snapshots: a chat starts from the runner's image and a clone, or
 *   works in a folder of the computer (`isOwnFolderSandbox`).
 * - Previews and the terminal go through a Cloudflare tunnel, so the computer
 *   opens no port. With `COMPUTER_PREVIEW_DOMAIN` set, each port keeps its
 *   address; without it, a restart of the connector gives a new one.
 * - It cannot apply an egress allowlist, so it refuses an app that has one.
 * - It is never part of a sweep: `list` is empty, and an offline computer is
 *   an error, never a missing sandbox.
 */
export class ComputerSandboxClient implements SandboxClient {
  readonly kind = "computer";
  readonly accountKey = "computer";

  constructor(private readonly transport: ComputerTransport) {}

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    const source = params.forkFrom ? placeOf(params.forkFrom) : null;
    const computerId = source?.computerId ?? params.computerId;
    if (!computerId) throw new Error("No computer was chosen");
    const labels = params.lifecycle.labels ?? {};
    if (sandboxNetworkPolicy(labels)) {
      throw new Error(
        "This app limits which hosts its sandboxes can reach, and Eva cannot apply that limit on a computer. Use a cloud sandbox.",
      );
    }
    const vcpus = params.vcpus ?? DEFAULT_VCPUS;
    const { ownFolder } = params;
    if (source && ownFolder) throw new Error("A chat in a folder cannot be a copy");
    const prefix = ownFolder ? OWN_FOLDER_CONTAINER_PREFIX : "eva-";
    const place = { computerId, name: `${prefix}${randomBytes(6).toString("hex")}` };
    const handle = new ComputerSandboxHandle(place, this.transport);
    await handle.create({
      vcpus,
      memoryGb: vcpus * 2,
      labels: { ...labels, [COMPUTER_CONTAINER_LABEL]: computerId },
      ...(source ? { copyOf: source.name } : {}),
      ...(ownFolder ? { ownFolder } : {}),
    });
    return handle;
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    const handle = new ComputerSandboxHandle(
      placeOf(sandboxId),
      this.transport,
    );
    await handle.refresh();
    const owner = foreignSandboxDeployment(handle.labels);
    if (owner !== null) {
      const detail = `sandbox ${sandboxId} belongs to Convex deployment ${owner}`;
      throw new SandboxProviderError(detail, { httpStatus: 404, detail });
    }
    return handle;
  }

  async getSnapshot(): Promise<SandboxSnapshotInfo | null> {
    return null;
  }
  async deleteSnapshot(): Promise<boolean> {
    return false;
  }
  async deleteReadySnapshot(): Promise<boolean> {
    return false;
  }
  async *list(): AsyncGenerator<SandboxListing> {}
  async *listSnapshots(): AsyncGenerator<SandboxSnapshotListing> {}
  async *auditPolicies(): AsyncGenerator<SandboxPolicyAudit> {}
}
