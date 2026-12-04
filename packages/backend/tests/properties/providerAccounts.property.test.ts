import { expect, test } from "bun:test";
import fc from "fast-check";
import { carriedAccountForProvider, defaultAccountForProvider } from "@eva/shared";

const PROVIDERS = ["claude", "codex", "cursor", "opencode"];

const accountsArb = fc
  .array(
    fc.record({ provider: fc.constantFrom(...PROVIDERS), isOwn: fc.boolean() }),
    { maxLength: 8 },
  )
  .map((accounts) => accounts.map((account, index) => ({ ...account, id: `acct_${index}` })));

test("4b948b101: the creator default is never a teammate's shared account, and is found whenever an own account fits", () => {
  fc.assert(
    fc.property(accountsArb, fc.constantFrom(...PROVIDERS), (accounts, provider) => {
      const picked = defaultAccountForProvider(accounts, provider);
      const account = accounts.find((candidate) => candidate.id === picked);
      if (picked === null) {
        expect(accounts.some((candidate) => candidate.isOwn && candidate.provider === provider)).toBe(false);
        return;
      }
      expect(account?.isOwn).toBe(true);
      expect(account?.provider).toBe(provider);
    }),
  );
});

test("4b948b101: a model switch only lands on a shared account when the user had already picked it", () => {
  fc.assert(
    fc.property(
      accountsArb,
      fc.option(fc.integer({ min: 0, max: 9 }), { nil: null }),
      fc.constantFrom(...PROVIDERS),
      (accounts, currentIndex, provider) => {
        const currentId = currentIndex === null ? null : `acct_${currentIndex}`;
        const picked = carriedAccountForProvider(accounts, currentId, provider);
        if (picked === null) return;
        const account = accounts.find((candidate) => candidate.id === picked);
        expect(account?.provider).toBe(provider);
        if (account?.isOwn === false) expect(picked).toBe(currentId);
      },
    ),
  );
});
