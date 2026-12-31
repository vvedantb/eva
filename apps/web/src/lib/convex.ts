import { count, record, sampled } from "./rum";
import type { BrowserMetric } from "@eva/shared/performanceMetrics";
import { pingServer, watchSocket } from "@eva/shared/socketWatch";
import { getFunctionName, type FunctionArgs, type FunctionReturnType, type ArgsAndOptions, type FunctionReference, type FunctionReference_future } from "convex/server";
import { convexToJson } from "convex/values";
import { ConvexReactClient, type MutationOptions, type WatchQueryOptions } from "convex/react";
import { clientEnv } from "@/env/client";
import { convexDeploymentUrl } from "./convexDeploymentUrl";

if (!clientEnv.VITE_CONVEX_URL) {
  throw new Error("Missing VITE_CONVEX_URL in your .env file");
}

const mutationMetrics = new Map<string, BrowserMetric>([
  ["sessions:submitNewWork", "taskCreate"], ["sessions:createBatch", "taskCreate"],
  ["sessions:updateWork", "taskUpdate"], ["sessions:updateStatus", "taskUpdate"],
  ["sessions:deleteWork", "taskArchive"], ["chats:send", "sendAck"], ["chats:stop", "cancelAck"],
]);

class MeasuredClient extends ConvexReactClient {
  override mutation<M extends FunctionReference<"mutation"> | FunctionReference_future<"mutation">>(
    ref: M, ...args: ArgsAndOptions<M, MutationOptions<FunctionArgs<M>>>
  ): Promise<FunctionReturnType<M>> {
    const metric = mutationMetrics.get(getFunctionName(ref));
    const start = performance.now();
    const result = super.mutation(ref, ...args);
    if (metric) void result.then(() => record(metric, performance.now() - start), () => {});
    return result;
  }

  private active = new Map<string, number>();

  override watchQuery<Q extends FunctionReference<"query"> | FunctionReference_future<"query">>(
    query: Q, ...args: ArgsAndOptions<Q, WatchQueryOptions>
  ) {
    const watch = super.watchQuery(query, ...args);
    const subscribe = watch.onUpdate;
    watch.onUpdate = callback => {
      const key = getFunctionName(query) + JSON.stringify(convexToJson(args[0] ?? {}));
      const started = performance.now();
      let first = true;
      let previous: unknown;
      try {
        previous = watch.localQueryResult();
        record("queryCacheHit", previous === undefined ? 0 : 100);
        if (previous !== undefined) {
          record("queryFirstResult", 0);
          if (getFunctionName(query) === "needsYou:list") record("needsYouOpen", 0);
          first = false;
        }
      } catch {
        first = false;
      }
      const stop = subscribe(() => {
        if (first) {
          record("queryFirstResult", performance.now() - started);
          if (getFunctionName(query) === "needsYou:list") record("needsYouOpen", performance.now() - started);
        } else count("subscriptionUpdates");
        try {
          const current = watch.localQueryResult();
          if (!first && current !== undefined && current === previous) count("unchangedUpdates");
          previous = current;
        } catch {
          previous = undefined;
        }
        first = false;
        callback();
      });
      const active = this.active.get(key) ?? 0;
      count("subscriptionStarts");
      count("duplicateSubscriptions", active > 0 ? 1 : 0);
      this.active.set(key, active + 1);
      return () => {
        stop();
        const left = (this.active.get(key) ?? 1) - 1;
        if (left) this.active.set(key, left);
        else this.active.delete(key);
      };
    };
    return watch;
  }
}

let disconnectedAt = 0;

class MeasuredSocket extends WebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    this.addEventListener("close", () => { disconnectedAt ||= performance.now(); }, { once: true });
    this.addEventListener("open", () => {
      if (disconnectedAt) record("reconnect", performance.now() - disconnectedAt);
      disconnectedAt = 0;
    });
    this.addEventListener("message", event => {
      if (typeof event.data === "string") count("convexReceivedBytes", new Blob([event.data]).size);
    });
  }
  override send(data: Parameters<WebSocket["send"]>[0]) {
    super.send(data);
    if (typeof data === "string") count("convexSentBytes", new Blob([data]).size);
  }
}

const triggerConvexOnlineListener = () => { window.dispatchEvent(new Event("online")); };
const { webSocketConstructor, wake } = watchSocket(sampled ? MeasuredSocket : WebSocket, {
  ping: () => pingServer(convex),
  reconnectNow: triggerConvexOnlineListener,
});

const Client = sampled ? MeasuredClient : ConvexReactClient;
export const convex = new Client(
  convexDeploymentUrl(clientEnv.VITE_CONVEX_URL, window.location.origin),
  { webSocketConstructor },
);

const isShown = () => document.visibilityState !== "hidden";

window.addEventListener("online", event => {
  if (event.isTrusted && isShown()) wake();
});
document.addEventListener("visibilitychange", () => {
  if (!isShown()) return;
  triggerConvexOnlineListener();
  wake();
});
