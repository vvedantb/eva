import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import { resolveUserDisplayFirstName } from "./defaults";
import { isAccountUsableBy } from "./sharing";

export type MessageCredential = {
  credentialSourceLabel: string;
  credentialAccountId: Id<"userProviderAccounts"> | undefined;
};

const TEAM_CREDENTIAL: MessageCredential = {
  credentialSourceLabel: "Team",
  credentialAccountId: undefined,
};

export async function resolveCredentialSourceLabel(
  db: GenericDatabaseReader<DataModel>,
  providerAccountId: Id<"userProviderAccounts"> | undefined,
  ownerUserId?: Id<"users">,
): Promise<string> {
  const credential = await resolveMessageCredential(
    db,
    providerAccountId,
    ownerUserId,
  );
  return credential.credentialSourceLabel;
}

export async function resolveMessageCredential(
  db: GenericDatabaseReader<DataModel>,
  providerAccountId: Id<"userProviderAccounts"> | undefined,
  ownerUserId?: Id<"users">,
): Promise<MessageCredential> {
  if (!providerAccountId) return TEAM_CREDENTIAL;
  const account = await db.get(providerAccountId);
  if (!account) return TEAM_CREDENTIAL;
  if (
    ownerUserId !== undefined &&
    !(await isAccountUsableBy(db, account, ownerUserId))
  )
    return TEAM_CREDENTIAL;
  const name = await resolveUserDisplayFirstName(db, account.userId);
  const legacy = account.label.trim();
  return {
    credentialSourceLabel: name || (legacy.length > 0 ? legacy : "Team"),
    credentialAccountId: providerAccountId,
  };
}
