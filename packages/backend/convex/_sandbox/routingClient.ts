"use node";

import type {
  SandboxClient,
  SandboxCreateParams,
  SandboxHandle,
  SandboxKind,
  SandboxListing,
  SandboxPolicyAudit,
  SandboxProviderKind,
  SandboxSnapshotInfo,
  SandboxSnapshotListing,
} from "./provider";
import { missingProviderMessage, sandboxProviderOf } from "./sandboxRef";

/**
 * One client over every provider an app has keys for. New sandboxes go to
 * `kind`; anything that names an existing sandbox or snapshot goes to the
 * provider that owns the id, and fails when the app has no key for it. A fork
 * stays with its source. A listing fails when one provider fails: a sweep must
 * never take a missing row for a deleted sandbox. For the same reason, an app
 * with no key fails on a listing and on `accountKey`; its computers still work.
 */
export class RoutingSandboxClient implements SandboxClient {
  constructor(
    readonly kind: SandboxProviderKind,
    private readonly keyed: ReadonlyArray<SandboxClient>,
    private readonly computers: SandboxClient | null = null,
    private readonly missing: string | null = null,
  ) {}

  get accountKey(): string {
    return this.clients
      .map((client) => client.accountKey)
      .sort()
      .join("+");
  }

  private get clients(): ReadonlyArray<SandboxClient> {
    if (this.keyed.length === 0) throw this.noKey(this.kind);
    return this.keyed;
  }

  private noKey(kind: SandboxProviderKind): Error {
    const known = kind === this.kind ? this.missing : null;
    return new Error(known ?? missingProviderMessage(kind));
  }

  private on(kind: SandboxKind): SandboxClient {
    if (kind === "computer") {
      if (!this.computers) throw new Error("Computers cannot be reached here");
      return this.computers;
    }
    const client = this.keyed.find((candidate) => candidate.kind === kind);
    if (!client) throw this.noKey(kind);
    return client;
  }

  private owner(ref: string): SandboxClient {
    return this.on(sandboxProviderOf(ref));
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    const source = params.forkFrom ?? params.snapshot;
    const client = source
      ? this.owner(source)
      : this.on(params.computerId ? "computer" : this.kind);
    return await client.create(params);
  }

  async get(sandboxId: string): Promise<SandboxHandle> {
    return await this.owner(sandboxId).get(sandboxId);
  }

  async getSnapshot(ref: string): Promise<SandboxSnapshotInfo | null> {
    return await this.owner(ref).getSnapshot(ref);
  }

  async deleteSnapshot(ref: string): Promise<boolean> {
    return await this.owner(ref).deleteSnapshot(ref);
  }

  async deleteReadySnapshot(ref: string): Promise<boolean> {
    return await this.owner(ref).deleteReadySnapshot(ref);
  }

  list(): AsyncIterable<SandboxListing> {
    return this.each((client) => client.list());
  }

  listSnapshots(): AsyncIterable<SandboxSnapshotListing> {
    return this.each((client) => client.listSnapshots());
  }

  auditPolicies(deployment: string): AsyncIterable<SandboxPolicyAudit> {
    return this.each((client) => client.auditPolicies(deployment));
  }

  private async *each<T>(
    read: (client: SandboxClient) => AsyncIterable<T>,
  ): AsyncGenerator<T> {
    for (const client of this.clients) yield* read(client);
  }
}
