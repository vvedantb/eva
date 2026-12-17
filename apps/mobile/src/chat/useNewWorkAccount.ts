import { api, getAIModelProvider, type AIModel, type Id } from "@eva/backend";
import { carriedAccountForProvider, defaultAccountForProvider, toPickerAccounts } from "@eva/shared";
import { useQuery } from "convex/react";
import { useState } from "react";
import type { AccountPick } from "@/chat/ModelChip";

/**
 * The account for new work (a session or quick task), as the web
 * `useProviderAccounts`: the viewer's own accounts plus teammates' shared
 * ones (`userProviderAccounts.listSelectable`). Until a pick, it follows the
 * creator default for `model`; a model switch carries an explicit pick
 * (`carriedAccountForProvider`).
 */
export function useNewWorkAccount(model: AIModel) {
  const accounts = toPickerAccounts(useQuery(api.userProviderAccounts.listSelectable, {}) ?? []);
  const [picked, setPicked] = useState<Id<"userProviderAccounts"> | null | undefined>(undefined);
  const value = picked === undefined ? defaultAccountForProvider(accounts, getAIModelProvider(model)) : picked;
  const account: AccountPick = { accounts, value, onChange: setPicked };
  return {
    account,
    onModelChange: (next: AIModel) => {
      if (picked !== undefined) setPicked(carriedAccountForProvider(accounts, picked, getAIModelProvider(next)));
    },
    reset: () => setPicked(undefined),
  };
}
