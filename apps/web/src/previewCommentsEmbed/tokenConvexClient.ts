import { ConvexReactClient, type Watch } from "convex/react";
import {
  getFunctionName,
  type ArgsAndOptions,
  type FunctionReference,
  type FunctionReference_future,
  type FunctionReturnType,
  type OptionalRestArgs,
} from "convex/server";
import { api, type Id } from "@eva/backend";

type ServerValue = object | string | null | undefined;

function serverResult<T>(value: ServerValue): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- Each token function returns the same validator as the function it stands in for; like ConvexReactClient, the function reference types it.
  return value as T;
}

/**
 * The token names its user, chat and repo itself, so the typed Convex calls the
 * comment UI makes carry these stand-in ids, which the token client drops.
 */
export const TOKEN_CHAT_ID: Id<"sessionChats"> = serverResult("token");
export const TOKEN_USER_ID: Id<"users"> = serverResult("token");
export const TOKEN_REPO_ID: Id<"githubRepos"> = serverResult("token");

type Args = Record<string, ServerValue | boolean | number>;

const QUERIES: Record<string, FunctionReference<"query">> = {
  "previewComments:list": api.previewComments.listByToken,
  "threads:posts": api.previewComments.threadPostsByToken,
  "previewComments:links": api.previewComments.linksByToken,
  "threads:question": api.previewComments.threadQuestionByToken,
  "teamMembers:listForRepo": api.previewComments.peopleByToken,
  "threads:readState": api.previewComments.threadReadStateByToken,
  "mentions:listData": api.previewComments.mentionDataByToken,
  "mentions:getEntity": api.previewComments.mentionEntityByToken,
  "presence:list": api.previewPresence.listByToken,
};

const MUTATIONS: Record<string, FunctionReference<"mutation">> = {
  "previewComments:setResolved": api.previewComments.setResolvedByToken,
  "previewComments:remove": api.previewComments.removeByToken,
  "threads:reply": api.previewComments.threadReplyByToken,
  "threads:answerQuestion": api.previewComments.answerThreadQuestionByToken,
  "messages:generateUploadUrl": api.previewComments.generateUploadUrlByToken,
  "threads:markRead": api.previewComments.markThreadReadByToken,
};

const PRESENCE_MUTATIONS: Record<string, FunctionReference<"mutation">> = {
  "presence:heartbeat": api.previewPresence.heartbeatByToken,
  "presence:disconnect": api.previewPresence.disconnectByToken,
  "presence:updateCursor": api.previewPresence.updateCursorByToken,
};

const STAND_IN_ARGS = new Set(["chatId", "repoId", "userId", "interval"]);

const LOADING: Watch<undefined> = {
  onUpdate: () => () => {},
  localQueryResult: () => undefined,
  journal: () => undefined,
};

/**
 * A live Convex client for the comment UI on a direct sandbox link. The few
 * functions the UI calls run as their `…ByToken` twins in `previewComments`,
 * which take the link's token instead of a signed-in user. Other queries stay
 * loading, and other mutations (read state) do nothing. `onChange` runs after
 * a mutation and on every comment list update, so the page refreshes its pins.
 * Without `live` it never connects: the comment UI then makes no calls.
 */
export class TokenConvexClient extends ConvexReactClient {
  private readonly token: string;
  private readonly onChange: () => void;

  constructor(live: { token: string; cloud: string } | null, onChange: () => void) {
    super(live?.cloud ?? "https://preview-comments.invalid");
    this.token = live?.token ?? "";
    this.onChange = onChange;
  }

  private tokenArgs(args: Args | undefined): Args {
    const rest = Object.fromEntries(
      Object.entries(args ?? {}).filter(([key]) => !STAND_IN_ARGS.has(key)),
    );
    return { ...rest, token: this.token };
  }

  override watchQuery<Query extends FunctionReference<"query"> | FunctionReference_future<"query">>(
    query: Query,
    ...argsAndOptions: ArgsAndOptions<Query, object>
  ): Watch<FunctionReturnType<Query>> {
    const name = getFunctionName(query);
    const twin = QUERIES[name];
    if (!twin) return serverResult(LOADING);
    const watch = super.watchQuery(twin, this.tokenArgs(argsAndOptions[0]));
    return {
      onUpdate: (callback) =>
        watch.onUpdate(() => {
          if (name === "previewComments:list") this.onChange();
          callback();
        }),
      localQueryResult: () => serverResult(watch.localQueryResult() ?? undefined),
      journal: () => watch.journal(),
    };
  }

  override query<Query extends FunctionReference<"query"> | FunctionReference_future<"query">>(
    query: Query,
    ...args: OptionalRestArgs<Query>
  ): Promise<FunctionReturnType<Query>> {
    const twin = QUERIES[getFunctionName(query)];
    if (!twin) return Promise.reject(new Error("Not available on this page"));
    return super
      .query(twin, this.tokenArgs(args[0]))
      .then((value: ServerValue) => serverResult(value ?? undefined));
  }

  override async mutation<Mutation extends FunctionReference<"mutation"> | FunctionReference_future<"mutation">>(
    mutation: Mutation,
    ...argsAndOptions: ArgsAndOptions<Mutation, object>
  ): Promise<FunctionReturnType<Mutation>> {
    const name = getFunctionName(mutation);
    const presenceTwin = PRESENCE_MUTATIONS[name];
    if (presenceTwin) {
      return serverResult(
        await super.mutation(presenceTwin, this.tokenArgs(argsAndOptions[0])),
      );
    }
    const twin = MUTATIONS[name];
    if (!twin) return serverResult(null);
    const result: ServerValue = await super.mutation(twin, this.tokenArgs(argsAndOptions[0]));
    this.onChange();
    return serverResult(result);
  }

  override action<Action extends FunctionReference<"action"> | FunctionReference_future<"action">>(
    action: Action,
    ..._args: OptionalRestArgs<Action>
  ): Promise<FunctionReturnType<Action>> {
    return Promise.reject(
      new Error(`${getFunctionName(action)} is not available on this page`),
    );
  }
}
