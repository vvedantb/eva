import { ConvexReactClient, type Watch } from "convex/react";
import {
  getFunctionName,
  type ArgsAndOptions,
  type FunctionReference,
  type FunctionReturnType,
  type OptionalRestArgs,
} from "convex/server";
import type { ConnectionState } from "convex/browser";
import type { Id } from "@eva/backend";
import {
  callPreviewCommentsApi,
  listPeople,
  objectsAt,
  uploadUrl,
  type EvaSession,
} from "@eva/shared/previewCommentsApi";

const POLL_MS = 3_000;

function serverResult<T>(value: object | string | null | undefined): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- The token API returns the Convex function's own JSON; like ConvexReactClient, the function reference types it.
  return value as T;
}

/**
 * The token names its one chat and repo itself, so the typed Convex calls the
 * comment UI makes carry these stand-in ids, which the token client ignores.
 */
export const TOKEN_CHAT_ID: Id<"sessionChats"> = serverResult("token");
export const TOKEN_REPO_ID: Id<"githubRepos"> = serverResult("token");

const CONNECTED: ConnectionState = {
  hasInflightRequests: false,
  isWebSocketConnected: true,
  timeOfOldestInflightRequest: null,
  hasEverConnected: true,
  connectionCount: 1,
  connectionRetries: 0,
  inflightMutations: 0,
  inflightActions: 0,
};

type Args = Record<string, unknown>;

function stringArg(args: Args, key: string): string {
  const value = args[key];
  if (typeof value !== "string") throw new Error(`Missing ${key}`);
  return value;
}

interface Live {
  value: object | undefined;
  json: string;
  listeners: Set<() => void>;
  load: () => Promise<object>;
}

function queryLoader(
  session: EvaSession,
  name: string,
  args: Args,
): (() => Promise<object>) | null {
  if (name === "previewComments:list") {
    return async () =>
      objectsAt(await callPreviewCommentsApi(session, "list", {}), "comments");
  }
  if (name === "previewComments:thread") {
    const id = stringArg(args, "id");
    return async () =>
      objectsAt(
        await callPreviewCommentsApi(session, "thread", { id }),
        "replies",
      );
  }
  if (name === "teamMembers:listForRepo") {
    return async () =>
      (await listPeople(session)).map((person) => ({
        _id: person.id,
        fullName: person.label,
      }));
  }
  return null;
}

async function runMutation(
  session: EvaSession,
  name: string,
  args: Args,
): Promise<string | null> {
  if (name === "previewComments:setResolved") {
    await callPreviewCommentsApi(session, "resolve", {
      id: stringArg(args, "id"),
      resolved: args.resolved === true,
    });
    return null;
  }
  if (name === "previewComments:reply") {
    const attachments = Array.isArray(args.attachments) ? args.attachments : [];
    await callPreviewCommentsApi(session, "reply", {
      id: stringArg(args, "id"),
      content: stringArg(args, "content"),
      attachments: attachments.filter((item) => typeof item === "string"),
    });
    return null;
  }
  if (name === "messages:generateUploadUrl") return uploadUrl(session);
  return null;
}

/**
 * A Convex client for the preview comments embed on a direct sandbox link. It
 * never opens a socket: the few functions the comment UI calls map to the
 * token API (`/preview-comments/<op>`), and live queries poll it every 3 s
 * while the page is visible. Other queries stay loading, and other mutations
 * (read state) do nothing. After a mutation every live query reloads and
 * `onChange` runs, so the page can refresh its pins.
 *
 * Results are the server's JSON, typed by the function reference, the same
 * trust the real Convex client gives its results.
 */
export class TokenConvexClient extends ConvexReactClient {
  private readonly session: EvaSession;
  private readonly onChange: () => void;
  private readonly live = new Map<string, Live>();
  private timer = 0;

  constructor(session: EvaSession, onChange: () => void) {
    super("https://preview-comments.invalid");
    this.session = session;
    this.onChange = onChange;
  }

  override watchQuery<Query extends FunctionReference<"query">>(
    query: Query,
    ...argsAndOptions: ArgsAndOptions<Query, object>
  ): Watch<FunctionReturnType<Query>> {
    const name = getFunctionName(query);
    const args: Args = argsAndOptions[0] ?? {};
    const key = `${name}:${JSON.stringify(args)}`;
    return {
      onUpdate: (callback) => {
        const entry = this.entry(key, name, args);
        if (!entry) return () => {};
        entry.listeners.add(callback);
        this.startPolling();
        return () => {
          entry.listeners.delete(callback);
          if (entry.listeners.size > 0) return;
          this.live.delete(key);
          if (this.live.size === 0) this.stopPolling();
        };
      },
      localQueryResult: () =>
        serverResult<FunctionReturnType<Query>>(this.live.get(key)?.value),
      journal: () => undefined,
    };
  }

  override query<Query extends FunctionReference<"query">>(
    query: Query,
    ...args: OptionalRestArgs<Query>
  ): Promise<FunctionReturnType<Query>> {
    const load = queryLoader(this.session, getFunctionName(query), args[0] ?? {});
    if (!load) return Promise.reject(new Error("Not available on this page"));
    return load().then((value) => serverResult<FunctionReturnType<Query>>(value));
  }

  override async mutation<Mutation extends FunctionReference<"mutation">>(
    mutation: Mutation,
    ...argsAndOptions: ArgsAndOptions<Mutation, object>
  ): Promise<FunctionReturnType<Mutation>> {
    const result = await runMutation(
      this.session,
      getFunctionName(mutation),
      argsAndOptions[0] ?? {},
    );
    this.refresh();
    this.onChange();
    return serverResult<FunctionReturnType<Mutation>>(result);
  }

  override action<Action extends FunctionReference<"action">>(
    action: Action,
    ..._args: OptionalRestArgs<Action>
  ): Promise<FunctionReturnType<Action>> {
    return Promise.reject(
      new Error(`${getFunctionName(action)} is not available on this page`),
    );
  }

  override connectionState(): ConnectionState {
    return CONNECTED;
  }

  override subscribeToConnectionState(): () => void {
    return () => {};
  }

  /** Reloads every live query now, after a change made outside this client. */
  refresh(): void {
    void this.reloadAll();
  }

  override async close(): Promise<void> {
    this.stopPolling();
    this.live.clear();
  }

  private entry(key: string, name: string, args: Args): Live | null {
    const existing = this.live.get(key);
    if (existing) return existing;
    const load = queryLoader(this.session, name, args);
    if (!load) return null;
    const entry: Live = { value: undefined, json: "", listeners: new Set(), load };
    this.live.set(key, entry);
    void this.reload(entry);
    return entry;
  }

  private async reload(entry: Live): Promise<void> {
    const value = await entry.load().catch(() => null);
    if (value === null) return;
    const json = JSON.stringify(value);
    if (json === entry.json) return;
    entry.value = value;
    entry.json = json;
    for (const listener of entry.listeners) listener();
  }

  private reloadAll(): Promise<void[]> {
    return Promise.all([...this.live.values()].map((entry) => this.reload(entry)));
  }

  private startPolling(): void {
    if (this.timer) return;
    this.timer = window.setInterval(() => {
      if (!document.hidden) void this.reloadAll();
    }, POLL_MS);
  }

  private stopPolling(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }
}
