import { expect, test } from "bun:test";
import { deletedChatFilesLine } from "./archive";

const until = new Date(2026, 11, 30, 20, 19).getTime();

test("a deleted chat says what Restore brings back", () => {
  expect(deletedChatFilesLine({ sandboxStartAttempt: 1, archive: { sandboxDeleteAfter: until } })).toBe(
    "Files kept until 30 Dec, 20:19",
  );
  expect(deletedChatFilesLine({ sandboxStartAttempt: 1, archive: {} })).toBe(
    "Files deleted. Pushed work is on the branch.",
  );
  expect(deletedChatFilesLine({ sandboxId: "box", sandboxStartAttempt: 1 })).toBeUndefined();
  expect(deletedChatFilesLine({ archive: {} })).toBeUndefined();
  expect(deletedChatFilesLine({ controlsComputer: true, sandboxStartAttempt: 1, archive: {} })).toBeUndefined();
});
