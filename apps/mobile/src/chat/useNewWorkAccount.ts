import { api, getAIModelProvider, type AIModel, type Id } from "@eva/backend";
import { carriedAccountForProvider, defaultAccountForProvider, toPickerAccounts } from "@eva/shared";
import { useQuery } from "convex/react";
import { useState } from "react";
import type { AccountPick } from "@/chat/ModelChip";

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
