import { getAIModelProvider } from "@eva/backend";
import { carriedAccountForProvider, defaultAccountForProvider } from "@eva/shared";

type SelectableAccount = { id: string; provider: string; isOwn: boolean };

export function defaultProviderAccountId(
  accounts: ReadonlyArray<SelectableAccount>,
  model: string | null | undefined,
): string | null {
  return defaultAccountForProvider(accounts, getAIModelProvider(model));
}

export function providerAccountIdForModel(
  accounts: ReadonlyArray<SelectableAccount>,
  currentAccountId: string | null,
  model: string | null | undefined,
): string | null {
  return carriedAccountForProvider(accounts, currentAccountId, getAIModelProvider(model));
}
