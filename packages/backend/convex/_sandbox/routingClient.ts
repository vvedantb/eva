"use node";

import { errorMessage } from "@vvedantb/server";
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
import { sandboxProviderOf } from "./sandboxRef";

/**
 * One client over every provider an app has keys for. New sandboxes go to
 * `active`; anything that names an existing sandbox or snapshot goes to the
 * provider that owns the id. A fork stays with its source.
 */
export class RoutingSandboxClient implements SandboxClient {
  readonly kind: SandboxProviderKind;
  readonly accountKey: string;

  constructor(
    private readonly active: SandboxClient,
    private readonly others: ReadonlyArray<SandboxClient>,
  ) {
    this.kind = active.kind;
    this.accountKey = [active, ...others]
      .map((client) => client.accountKey)
      .sort()
      .join("+");
  }

  private owner(ref: string): SandboxClient {
    const kind = sandboxProviderOf(ref);
    const client = [this.active, ...this.others].find(
      (candidate) => candidate.kind === kind,
    );
    if (!client) throw new Error(missingProviderMessage(kind));
    return client;
  }

  async create(params: SandboxCreateParams): Promise<SandboxHandle> {
    const source = params.forkFrom ?? params.snapshot;
    return await (source ? this.owner(source) : this.active).create(params);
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
    yield* read(this.active);
    for (const client of this.others) {
      try {
        yield* read(client);
      } catch (error) {
        console.warn(
          `[sandbox] ${client.kind} listing failed (continuing): ${errorMessage(error)}`,
        );
      }
    }
  }
}

export function missingProviderMessage(kind: SandboxProviderKind): string {
  return kind === "vercel"
    ? "This sandbox runs on Vercel, but the app has no Vercel keys."
    : "This sandbox runs on Agent37, but the app has no AGENT37_API_KEY.";
}
