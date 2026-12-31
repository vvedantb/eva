import { expect, test } from "bun:test";
import { deletedChatFilesLine } from "./archive";

const until = new Date(2026, 11, 30, 20, 19).getTime();

test("a deleted chat says what Restore brings back", () => {
  expect(deletedChatFilesLine({ archive: { sandboxDeleteAfter: until } })).toBe("Files kept until 30 Dec, 20:19");
  expect(deletedChatFilesLine({ archive: { sandboxDeletedAt: until } })).toBe(
    "Files deleted. Pushed work is on the branch.",
  );
  expect(deletedChatFilesLine({ archive: {} })).toBeUndefined();
  expect(deletedChatFilesLine({ controlsComputer: true, archive: { sandboxDeletedAt: until } })).toBeUndefined();
});
