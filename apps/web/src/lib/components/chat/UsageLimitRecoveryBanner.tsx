import { useState } from "react";
import {
  api,
  findUsageLimitHold,
  getAIModelProvider,
  isHeldByUsageLimit,
  type Id,
} from "@eva/backend";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  Button,
  getProviderLabel,
  Spinner,
  tokenTransition,
} from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import { IconAlertTriangle, IconClock, IconX } from "@tabler/icons-react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { USAGE_LIMIT_RESUME_PROMPT } from "@eva/shared/agentTurnLimits";
import {
  findAutoResumeMessage,
  isUsageLimitFailure,
  resolveCredentialSourceLabel,
  USAGE_LIMIT_CANCEL_RESUME_FAILED,
  USAGE_LIMIT_RETRY_FAILED,
  USAGE_LIMIT_RETRY_HINT,
  USAGE_LIMIT_WAKE_HINT,
  usageLimitAutoResumeLabel,
  usageLimitAutoResumeSubtitle,
  usageLimitNoAccountCopy,
  usageLimitRecoverySubtitle,
  usageLimitHeadroom,
  usageLimitRecoveryTitle,
  usageLimitRetryCandidates,
} from "@eva/shared/usageLimitRecovery";
import { useQuantizedNow } from "@/lib/hooks/useQuantizedNow";
import { UsageLimitAccountOption } from "./UsageLimitAccountOption";
import type { SandboxChatSurface } from "./sandboxChatSurface";
import { useRetryLastTurnWithAccount } from "./useRetryLastTurnWithAccount";

interface ResolvedCandidate {
  key: string;
  name: string;
  isTeam: boolean;
  isOwn: boolean;
  accountId: Id<"userProviderAccounts"> | null;
}

/**
 * One-click recovery for a turn that failed on the provider's usage limit, in
 * any sandbox chat. Shown only while that failed reply is the newest message:
 * the retry stages a fresh assistant placeholder, which becomes the newest
 * message and dismisses the card without any extra state.
 *
 * The server queues `USAGE_LIMIT_RESUME_PROMPT` on the same credential when
 * the turn fails (`queueAutomaticContinue`), holds it until just after the
 * reset, then sends it. The queued message is the only state: removing it
 * cancels, and "Resume at reset" queues it again.
 *
 * Each account is a row with its own headroom, because the choice between them
 * is exactly the number the rows carry — switching to an account that is also
 * out costs another failed turn.
 */
export function UsageLimitRecoveryBanner({
  surface,
}: {
  surface: SandboxChatSurface;
}) {
  const recovery = surface.usageLimitRecovery;
  const [inFlightKey, setInFlightKey] = useState<string | null>(null);
  const [isTogglingResume, setIsTogglingResume] = useState(false);
  const removeQueued = useMutation(api.queuedMessages.remove);
  const retryLastTurn = useRetryLastTurnWithAccount(surface.entity);
  const now = useQuantizedNow(60_000);
  const newest = recovery?.messages.at(-1);
  const currentAccountId = recovery?.currentAccountId;
  const showsCard =
    recovery !== undefined &&
    isUsageLimitFailure(newest) &&
    currentAccountId !== undefined;
  const entries = useQuery(
    api.usageLimits.getForViewer,
    showsCard ? { now } : "skip",
  );

  let card = null;
  if (showsCard) {
    const { accounts, resolveAccountId, onSwitchAccount, isSandboxActive } =
      recovery;
    const provider = getAIModelProvider(surface.model);
    const providerLabel = getProviderLabel(provider);
    const candidates = usageLimitRetryCandidates({
      accounts,
      provider,
      currentAccountId,
    }).flatMap<ResolvedCandidate>((candidate) => {
      if (candidate.accountId === null) {
        return [{ ...candidate, isTeam: true, accountId: null }];
      }
      const accountId = resolveAccountId(candidate.accountId);
      if (accountId === undefined) return [];
      return [{ ...candidate, isTeam: false, accountId }];
    });

    const currentLabel = resolveCredentialSourceLabel(
      currentAccountId,
      accounts,
    );
    const title = usageLimitRecoveryTitle(currentLabel, providerLabel);
    const hold = findUsageLimitHold(recovery.messages.toReversed(), now);
    const resumeAt =
      hold !== null &&
      isHeldByUsageLimit(hold, surface.model, currentAccountId)
        ? hold.resumeAt
        : undefined;
    const autoResume = findAutoResumeMessage(recovery.queuedMessages);
    const sendCommand = surface.sendCommand;
    const subtitle =
      resumeAt !== undefined && autoResume !== undefined
        ? usageLimitAutoResumeSubtitle(resumeAt)
        : usageLimitRecoverySubtitle(newest.content, now);

    const handleToggleResume = (send: (command: string) => Promise<void>) => {
      setIsTogglingResume(true);
      const toggle =
        autoResume === undefined
          ? send(USAGE_LIMIT_RESUME_PROMPT)
          : catchMutationError(
              removeQueued({ id: autoResume._id }),
              USAGE_LIMIT_CANCEL_RESUME_FAILED,
              "chat-usage-limit-auto-resume",
            );
      void toggle
        .then(() => setIsTogglingResume(false))
        .catch(() => setIsTogglingResume(false));
    };

    const entryFor = (accountId: Id<"userProviderAccounts"> | null) =>
      entries?.find(
        (entry) => entry.providerAccountId === (accountId ?? undefined),
      );

    const handleRetry = (candidate: ResolvedCandidate) => {
      setInFlightKey(candidate.key);
      void catchMutationError(
        onSwitchAccount(candidate.accountId).then(() =>
          retryLastTurn(candidate.accountId),
        ),
        USAGE_LIMIT_RETRY_FAILED,
        "chat-usage-limit-retry",
      )
        .then(() => setInFlightKey(null))
        .catch(() => setInFlightKey(null));
    };

    card = (
      <m.div
        key={newest._id}
        className="mb-2 flex flex-col gap-3 rounded-surface bg-surface-secondary p-3"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={tokenTransition.fast}
      >
        <div className="flex items-start gap-2.5">
          <IconAlertTriangle
            size={18}
            className="mt-0.5 shrink-0 text-destructive"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {title}
            </p>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {candidates.length > 0 ? (
            <span className="hidden max-w-56 shrink-0 text-right text-xs text-muted-foreground sm:block">
              {USAGE_LIMIT_RETRY_HINT}
            </span>
          ) : null}
          {resumeAt !== undefined && sendCommand ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              disabled={isTogglingResume}
              onClick={() => handleToggleResume(sendCommand)}
            >
              {isTogglingResume ? (
                <Spinner variant="circle" size="sm" className="size-3.5" />
              ) : autoResume === undefined ? (
                <IconClock className="size-3.5" />
              ) : (
                <IconX className="size-3.5" />
              )}
              {usageLimitAutoResumeLabel(autoResume !== undefined)}
            </Button>
          ) : null}
        </div>
        {candidates.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {usageLimitNoAccountCopy(providerLabel)}
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {candidates.map((candidate) => (
              <UsageLimitAccountOption
                key={candidate.key}
                headroom={usageLimitHeadroom(
                  candidate,
                  entryFor(candidate.accountId),
                  now,
                )}
                isTeam={candidate.isTeam}
                disabled={
                  !isSandboxActive ||
                  surface.isExecuting ||
                  inFlightKey !== null
                }
                inFlight={inFlightKey === candidate.key}
                onSelect={() => handleRetry(candidate)}
              />
            ))}
            {isSandboxActive ? null : (
              <p className="px-3 pt-0.5 text-xs text-muted-foreground">
                {USAGE_LIMIT_WAKE_HINT}
              </p>
            )}
          </div>
        )}
      </m.div>
    );
  }

  return <AnimatePresence initial={false}>{card}</AnimatePresence>;
}
