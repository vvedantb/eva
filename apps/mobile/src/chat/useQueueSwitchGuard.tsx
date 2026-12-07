import {
  api,
  DEFAULT_AI_MODEL,
  findAIModelOption,
  findUsageLimitHold,
  getAIModelProvider,
  isHeldByUsageLimit,
  normalizeAIModel,
  type AIModel,
  type Id,
} from "@eva/backend";
import {
  modelDisplayLabel,
  QUEUE_SWITCH_COPY,
  queueSwitchAccountLabel,
  queueSwitchDescription,
  resolveCredentialSourceLabel,
} from "@eva/shared/usageLimitRecovery";
import { providerLabel } from "@vvedantb/native-ui/brand";
import { ConfirmDialog } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useState, type ReactNode } from "react";
import type { ModelPick } from "@/chat/ModelChip";


type PendingSwitch =
  | { kind: "model"; model: AIModel }
  | { kind: "account"; accountId: Id<"userProviderAccounts"> | null };

/**
 * The web `useChatQueueGate` model and account guard: while queued messages
 * wait out a usage limit, a switch to another provider or account would send
 * them now, so it asks first ("Send queued messages now?"), then switches the
 * held messages to the new credential (`queuedMessages.switchCredential`).
 * Returns the guarded pick and the confirm to render.
 */
export function useQueueSwitchGuard({
  parentId,
  messagesNewestFirst,
  now,
  pick,
  switchAccount,
}: {
  parentId: FunctionArgs<typeof api.queuedMessages.switchCredential>["parentId"] | undefined;
  messagesNewestFirst: Parameters<typeof findUsageLimitHold>[0];
  now: number;
  pick: Omit<ModelPick, "repoId"> | undefined;
  switchAccount: ((providerAccountId: Id<"userProviderAccounts"> | null) => Promise<void>) | undefined;
}): { pick: Omit<ModelPick, "repoId"> | undefined; dialog: ReactNode } {
  const queued = useQuery(api.queuedMessages.listByParent, parentId ? { parentId } : "skip");
  const switchCredential = useMutation(api.queuedMessages.switchCredential);
  const [pending, setPending] = useState<PendingSwitch | null>(null);
  const [switching, setSwitching] = useState(false);
  if (!pick) return { pick, dialog: null };

  const model = pick.model;
  const accountId = pick.account?.value ?? null;
  const hold = findUsageLimitHold(messagesNewestFirst, now);
  const heldCount = (queued ?? []).filter((message) =>
    isHeldByUsageLimit(hold, message.model ?? DEFAULT_AI_MODEL, message.providerAccountId ?? null),
  ).length;
  const releasesQueue = (nextModel: AIModel, nextAccountId: string | null) =>
    heldCount > 0 && !isHeldByUsageLimit(hold, nextModel, nextAccountId);

  const confirm = (next: PendingSwitch) => {
    setSwitching(true);
    const nextModel = next.kind === "model" ? next.model : model;
    const nextAccountId = next.kind === "account" ? next.accountId : accountId;
    const ready = next.kind === "account" && switchAccount ? switchAccount(next.accountId) : Promise.resolve();
    ready
      .then(() =>
        parentId === undefined ? null : switchCredential({ parentId, model: nextModel, providerAccountId: nextAccountId ?? undefined }),
      )
      .then(() => {
        if (next.kind === "model") pick.onModelChange(next.model);
        setPending(null);
        setSwitching(false);
      })
      .catch(() => {
        toast.error(QUEUE_SWITCH_COPY.failed, { id: "chat-queue-switch-credential" });
        setSwitching(false);
      });
  };

  const heldLabel = hold?.model === undefined ? "" : providerLabel(getAIModelProvider(normalizeAIModel(hold.model)));
  const pendingLabel =
    pending === null
      ? ""
      : pending.kind === "model"
        ? modelDisplayLabel(getAIModelProvider(pending.model), providerLabel(getAIModelProvider(pending.model)), findAIModelOption(pending.model).label)
        : queueSwitchAccountLabel(
            resolveCredentialSourceLabel(
              pending.accountId,
              (pick.account?.accounts ?? []).flatMap((account) => (account.id ? [{ id: account.id, label: account.label }] : [])),
            ),
          );

  const account = pick.account;
  const guarded: Omit<ModelPick, "repoId"> = {
    ...pick,
    onModelChange: (next) => {
      if (releasesQueue(next, accountId)) setPending({ kind: "model", model: next });
      else pick.onModelChange(next);
    },
    account: account
      ? {
          ...account,
          onChange: (next) => {
            if (releasesQueue(model, next)) setPending({ kind: "account", accountId: next });
            else account.onChange(next);
          },
        }
      : undefined,
  };

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open && !switching) setPending(null);
      }}
      title={QUEUE_SWITCH_COPY.title}
      description={queueSwitchDescription(heldCount, heldLabel, pendingLabel)}
      confirmLabel={QUEUE_SWITCH_COPY.confirm}
      onConfirm={() => {
        if (pending !== null) confirm(pending);
      }}
    />
  );
  return { pick: guarded, dialog };
}
