import { expect, test } from "bun:test";
import fc from "fast-check";
import { inboxDoneTarget } from "@eva/shared/inbox";

test("65987b436: Done never drops the notification held by an inbox row", () => {
  fc.assert(
    fc.property(
      fc.option(fc.string(), { nil: undefined }),
      fc.option(fc.string(), { nil: undefined }),
      (doneChatId, notificationId) => {
        const target = inboxDoneTarget({ doneChatId, notificationId });
        if (doneChatId === undefined && notificationId === undefined) {
          expect(target).toBeUndefined();
          return;
        }
        expect(target?.notificationId).toBe(notificationId);
        if (doneChatId !== undefined) {
          expect(target).toMatchObject({ kind: "chat", chatId: doneChatId });
        }
      },
    ),
  );
});
