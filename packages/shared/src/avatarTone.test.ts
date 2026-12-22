import { describe, expect, test } from "bun:test";
import { AVATAR_TONES, avatarTone } from "./avatarTone";
import { ACCENT_COLOR_KEYS } from "./themeTokens";
import { typingUsersFrom } from "./typingPresence";

describe("avatarTone", () => {
  test.each(ACCENT_COLOR_KEYS)("a saved %s accent sets the avatar colour, whatever the name", (accentColor) => {
    for (const firstName of ["Ada", "Alan", undefined]) {
      expect(avatarTone({ firstName, accentColor })).toBe(AVATAR_TONES[accentColor]);
    }
  });

  test("no two accents share an avatar colour", () => {
    const looks = ACCENT_COLOR_KEYS.map((accentColor) => {
      const { top, bottom } = avatarTone({ accentColor });
      return `${top} ${bottom}`;
    });
    expect(new Set(looks).size).toBe(ACCENT_COLOR_KEYS.length);
  });

  test("without a saved accent, the first name decides", () => {
    expect(avatarTone({ firstName: "Ada" })).toBe(avatarTone({ fullName: "ada Lovelace" }));
    expect(avatarTone({ firstName: "Ada" })).not.toBe(avatarTone({ firstName: "Alan" }));
  });
});

test.each(ACCENT_COLOR_KEYS)("the typing indicator keeps a %s accent", (accentColor) => {
  const members = [{ userId: "a", online: true, data: { isTyping: true, firstName: "Ada", accentColor } }];
  expect(typingUsersFrom(members, undefined)).toEqual([{ userId: "a", firstName: "Ada", accentColor }]);
});
