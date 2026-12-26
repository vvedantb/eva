"use node";

import type {
  SandboxClient,
  SandboxCreateParams,
  SandboxHandle,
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
 * never take a missing row for a deleted sandbox.
 */
export class RoutingSandboxClient implements SandboxClient {
  readonly accountKey: string;

  constructor(
    readonly kind: SandboxProviderKind,
    private readonly clients: ReadonlyArray<SandboxClient>,
  ) {
    this.accountKey = clients
      .map((client) => client.accountKey)
      .sort()
      .join("+");
  }

  private on(kind: SandboxProviderKind): SandboxClient {
    const client = this.clients.find((candidate) => candidate.kind === kind);
    if (!client) throw new Error(missingProviderMessage(kind));
    return client;
  }

  private owner(ref: string): SandboxClient {
    return this.on(sandboxProviderOf(ref));
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    const source = params.forkFrom ?? params.snapshot;
    return await (source ? this.owner(source) : this.on(this.kind)).create(
      params,
    );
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
