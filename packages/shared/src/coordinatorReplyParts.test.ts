import { describe, expect, test } from "bun:test";
import { replyPartOpenTag, splitCoordinatorReply } from "./coordinatorReplyParts";

const askA = "k17a1b2c3d4e5f6g7h8j9k0m1n2p3q4r";
const askB = "k17z9y8x7w6v5t4s3r2q1p0n9m8k7j6h";
const known = (id: string) => id === askA || id === askB;

describe("splitCoordinatorReply", () => {
  test("parts that answer two messages post one quoted bubble each", () => {
    const content = `<reply to="${askA}">\nThe login fix merged.\n</reply>\n<reply to="${askB}">\nI started the export task.\n</reply>`;
    expect(splitCoordinatorReply(content, known)).toEqual([
      { text: "The login fix merged.", quotedMessageId: askA },
      { text: "I started the export task.", quotedMessageId: askB },
    ]);
  });

  test("one answered message, unknown ids and plain replies post one bubble with no quote", () => {
    const one = `<reply to="${askA}">First.</reply>\n<reply to="${askA}">Second.</reply>`;
    expect(splitCoordinatorReply(one, known)).toEqual([{ text: "First.\n\nSecond." }]);
    const unknown = `<reply to="${askA}">Mine.</reply><reply to="k17notinthischat000000000">Other.</reply>`;
    expect(splitCoordinatorReply(unknown, known)).toEqual([{ text: "Mine.\n\nOther." }]);
    expect(splitCoordinatorReply("Done.", known)).toEqual([{ text: "Done." }]);
  });

  test("a part keeps the captures its tag names, without file names the tag cannot carry", () => {
    const open = replyPartOpenTag(askA, ["before.png", 'a"b.png', "after.png"]);
    expect(
      splitCoordinatorReply(`${open}Icon added.</reply>`, known, { quoteSinglePart: true }),
    ).toEqual([
      { text: "Icon added.", quotedMessageId: askA, captures: ["before.png", "after.png"] },
    ]);
    expect(splitCoordinatorReply(`${open}Icon added.</reply>`, known)).toEqual([
      { text: "Icon added." },
    ]);
  });

  test("quoteSinglePart keeps the quote when the reply answers one message", () => {
    const content = `<reply to="${askA}">The filters change merged.</reply>`;
    expect(splitCoordinatorReply(content, known, { quoteSinglePart: true })).toEqual([
      { text: "The filters change merged.", quotedMessageId: askA },
    ]);
    expect(splitCoordinatorReply("Done.", known, { quoteSinglePart: true })).toEqual([{ text: "Done." }]);
  });
});
