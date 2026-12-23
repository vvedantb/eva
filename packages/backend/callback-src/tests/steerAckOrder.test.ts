import { afterEach, expect, mock, test } from "bun:test";
import { endTurnOwnership } from "../runtime/turnLease.js";
import type { JsonObject } from "../types.js";

const realConfig = { ...(await import("../config.js")) };
mock.module("../config.js", () => ({
  ...realConfig,
  CLAIM_MUTATION: "sessionWorkflow:claimPendingTurn",
}));
const realClient = { ...(await import("../http/convexClient.js")) };
const callConvexWithRetry = mock<typeof realClient.callConvexWithRetry>();
mock.module("../http/convexClient.js", () => ({
  ...realClient,
  callConvexWithRetry,
}));
const { sendTurnCompletion } = await import("../runtime/completion.js");
const { deliverSteers, steerClaimArgs } = await import("../runtime/steering.js");

afterEach(() => {
  endTurnOwnership();
  callConvexWithRetry.mockReset();
});

test("a steer the agent took is confirmed before the turn reports its end", async () => {
  const sent: { path: string; args: JsonObject }[] = [];
  callConvexWithRetry.mockImplementation(async (_type, path, args) => {
    sent.push({ path, args: { ...args } });
    return null;
  });
  await deliverSteers([{ id: "row-1", text: "hi", prompt: "hi" }], async () => true);
  await sendTurnCompletion("sessionWorkflow:handleCompletion", { success: true });

  expect(sent.map((call) => call.path)).toEqual([
    "sessionWorkflow:claimPendingTurn",
    "sessionWorkflow:handleCompletion",
  ]);
  expect(sent[0]?.args).toMatchObject({
    acksOnly: true,
    steerAcks: [{ id: "row-1", delivered: true }],
  });
  expect(steerClaimArgs(false).steerAcks).toBeUndefined();
});
