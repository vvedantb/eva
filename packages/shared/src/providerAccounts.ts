import type { AIProvider, Id } from "@eva/backend";

export interface PickerAccount {
  id: Id<"userProviderAccounts">;
  provider: AIProvider;
  label: string;
  isOwn: boolean;
}

export function toPickerAccounts(
  accounts: ReadonlyArray<{
    _id: Id<"userProviderAccounts">;
    provider: AIProvider;
    label: string;
    isOwn: boolean;
    updatedAt: number;
  }>,
): PickerAccount[] {
  return [...accounts]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((account) => ({ id: account._id, provider: account.provider, label: account.label, isOwn: account.isOwn }));
}

type SelectableAccount = { id: string; provider: string; isOwn: boolean };

export function defaultAccountForProvider<T extends SelectableAccount>(
  accounts: ReadonlyArray<T>,
  provider: string,
): T["id"] | null {
  return accounts.find((account) => account.isOwn && account.provider === provider)?.id ?? null;
}

export function carriedAccountForProvider<T extends SelectableAccount>(
  accounts: ReadonlyArray<T>,
  currentAccountId: string | null,
  provider: string,
): T["id"] | null {
  const current = accounts.find((account) => account.id === currentAccountId);
  if (current && current.provider === provider) return current.id;
  return defaultAccountForProvider(accounts, provider);
}
