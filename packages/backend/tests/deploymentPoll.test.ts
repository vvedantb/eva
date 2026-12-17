import { expect, test } from "bun:test";
import {
  advanceDeploymentPoll,
  MAX_POLL_ATTEMPTS,
  startDeploymentPoll,
} from "../convex/_deployment/poll";

const waiting = { kind: "waiting" } as const;
const ready = {
  kind: "status",
  status: "deployed",
  url: "https://example.test",
  awaitingAlias: false,
} as const;

test("a fresh poll clears the old URL, rejects older jobs and settles only once", () => {
  const first = startDeploymentPoll();
  const second = startDeploymentPoll(first.deploymentPoll);
  expect(second.deploymentUrl).toBeUndefined();
  expect(advanceDeploymentPoll(second, first.deploymentPoll, ready)).toBeNull();
  expect(advanceDeploymentPoll(second, { attempt: 0 }, ready)).toBeNull();
  const finished = advanceDeploymentPoll(second, second.deploymentPoll, ready);
  expect(finished?.deploymentStatus).toBe("deployed");
  expect(finished?.deploymentUrl).toBe(ready.url);
  if (!finished) throw new Error("No result");
  expect(
    advanceDeploymentPoll(finished, second.deploymentPoll, waiting),
  ).toBeNull();
});

test("absent deployments, errors and non-terminal statuses stop at the retry limit", () => {
  for (const observation of [
    waiting,
    { kind: "status", status: "building", awaitingAlias: false } as const,
  ]) {
    const attempt = MAX_POLL_ATTEMPTS;
    const next = advanceDeploymentPoll(
      { deploymentStatus: "queued", deploymentUrl: "old" },
      { attempt },
      observation,
    );
    expect(next?.deploymentPoll.phase).toBe("settled");
    expect(next?.deploymentStatus).toBe("timed_out");
    expect(next?.deploymentUrl).toBeUndefined();
  }
});

test("retried alias lookup cannot regress a successful deployment", () => {
  const start = startDeploymentPoll();
  const next = advanceDeploymentPoll(start, start.deploymentPoll, {
    ...ready,
    url: undefined,
    awaitingAlias: true,
  });
  if (next?.deploymentPoll.phase !== "polling")
    throw new Error("Missing retry");
  expect(advanceDeploymentPoll(next, start.deploymentPoll, waiting)).toBeNull();
  const delayed = advanceDeploymentPoll(next, next.deploymentPoll, waiting);
  if (delayed?.deploymentPoll.phase !== "polling")
    throw new Error("Missing retry");
  expect(delayed.deploymentStatus).toBe("deployed");
  expect(
    advanceDeploymentPoll(delayed, delayed.deploymentPoll, ready)
      ?.deploymentUrl,
  ).toBe(ready.url);
});
