import { expect, test } from "bun:test";
import { isPreviewCommentCancel, previewCommentRequest } from "./previewComments";

const working = { mine: true, reply: { status: "working" as const } };
const done = { mine: true, reply: { status: "done" as const } };

test("offers cancel while work is open and undo once Eva has answered", () => {
  expect(previewCommentRequest(working, [])?.kind).toBe("cancel");
  expect(previewCommentRequest({ ...done, work: "building" }, [])?.kind).toBe("cancel");
  expect(previewCommentRequest(done, [])?.kind).toBe("undo");
});

test("offers nothing on a comment that is not yours, never reached Eva, is resolved or held", () => {
  for (const comment of [{ ...done, mine: false }, { mine: true }, { ...done, resolved: {} }, { ...done, heldUntil: 1 }]) {
    expect(previewCommentRequest(comment, [])).toBeNull();
  }
});

test("goes away once asked, and returns after a new ask", () => {
  const request = previewCommentRequest(working, []);
  const asked = { eva: false, text: `@Eva ${request?.text}` };
  expect(isPreviewCommentCancel(asked.text)).toBe(true);
  expect(previewCommentRequest(done, [asked, { eva: true, text: "Cancelled" }])).toBeNull();
  expect(previewCommentRequest(done, [asked, { eva: false, text: "@Eva make it red" }])?.kind).toBe("undo");
});
