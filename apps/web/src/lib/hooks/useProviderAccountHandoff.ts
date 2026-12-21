import { useState } from "react";
import type { Id } from "@eva/backend";

export function useProviderAccountHandoff(args: {
  persist: (
    providerAccountId: Id<"userProviderAccounts"> | null,
  ) => Promise<unknown>;
  prewarm: () => Promise<unknown>;
}): {
  isSwitchingAccount: boolean;
  switchProviderAccount: (
    providerAccountId: Id<"userProviderAccounts"> | null,
  ) => Promise<void>;
} {
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);

  const switchProviderAccount = (
    providerAccountId: Id<"userProviderAccounts"> | null,
  ): Promise<void> => {
    return (async () => {
      setIsSwitchingAccount(true);
      try {
        await args.persist(providerAccountId);
        await args.prewarm();
      } catch (error) {
        setIsSwitchingAccount(false);
        throw error;
      }
      setIsSwitchingAccount(false);
    })();
  };

  return { isSwitchingAccount, switchProviderAccount };
}
