import { describe, expect, test } from "bun:test";
import { annotationSender } from "./annotationSend";

const ANNOTATION = { pagePath: "/home", element: "<button.primary>" };

function harness(isExecuting: boolean, sendFails = false) {
  const calls: string[] = [];
  const submit = annotationSender({
    isExecuting,
    send: async (display, full, annotation, _attachments, expected) => {
      if (sendFails) throw new Error("boom");
      calls.push(`${expected}:${display}:${full}:${annotation.pagePath}`);
    },
    postError: async (content) => {
      calls.push(`error:${content}`);
    },
  });
  return { calls, submit };
}

describe("annotationSender", () => {
  test("posts a comment without @Eva for the team, even while a turn runs", async () => {
    const { calls, submit } = harness(true);
    await submit("too small", "rich", ANNOTATION);
    expect(calls).toEqual(["post:too small:rich:/home"]);
  });

  test("starts a turn when the comment mentions @Eva", async () => {
    const { calls, submit } = harness(false);
    await submit("@eva make it bigger", "rich", ANNOTATION);
    expect(calls).toEqual(["start:@eva make it bigger:rich:/home"]);
  });

  test("queues an @Eva comment while a turn runs", async () => {
    const { calls, submit } = harness(true);
    await submit("@Eva make it bigger", "rich", ANNOTATION);
    expect(calls).toEqual(["queue:@Eva make it bigger:rich:/home"]);
  });

  test("does not read an email address as @Eva", async () => {
    const { calls, submit } = harness(false);
    await submit("ask ruth@eva.dev", "rich", ANNOTATION);
    expect(calls).toEqual(["post:ask ruth@eva.dev:rich:/home"]);
  });

  test("posts a comment that picks only a teammate for the team", async () => {
    const { calls, submit } = harness(false);
    await submit("@[Ada](k17abcdefghijklmnop) look", "rich", ANNOTATION);
    expect(calls).toEqual([
      "post:@[Ada](k17abcdefghijklmnop) look:rich:/home",
    ]);
  });

  test("starts a turn for a picked @Eva", async () => {
    const { calls, submit } = harness(false);
    await submit("@[Eva](eva_coordinator_mention) fix", "rich", ANNOTATION);
    expect(calls).toEqual(["start:@[Eva](eva_coordinator_mention) fix:rich:/home"]);
  });

  test("posts a failed send into the chat", async () => {
    const { calls, submit } = harness(false, true);
    await submit("@Eva go", "rich", ANNOTATION);
    expect(calls).toEqual(["error:Error: boom"]);
  });
});
