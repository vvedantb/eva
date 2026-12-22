import { expect, test } from "bun:test";
import { ACCENT_COLOR_KEYS } from "./themeTokens";
import { typingUsersFrom } from "./typingPresence";

test.each(ACCENT_COLOR_KEYS)("the typing indicator keeps a %s accent", (accentColor) => {
  const members = [{ userId: "a", online: true, data: { isTyping: true, firstName: "Ada", accentColor } }];
  expect(typingUsersFrom(members, undefined)).toEqual([{ userId: "a", firstName: "Ada", accentColor }]);
});
