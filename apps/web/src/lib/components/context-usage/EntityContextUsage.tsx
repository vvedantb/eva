import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  CONTEXT_OVERLOAD_RATIO,
  contextCompactsAutomatically,
  contextUsageScope,
  contextUsedRatio,
} from "@eva/shared/contextUsage";
import type { Id, PrOwnerRef } from "@eva/backend";
import {
  Button,
  ContextUsage,
  ContextUsageTrigger,
  ContextUsageContent,
  ContextUsageContentHeader,
  ContextUsageContentBody,
  ContextUsageContentFooter,
} from "@vvedantb/ui";
import {
  ContextCostFooter,
  ContextMeterButton,
  ContextMeterHeader,
  ContextUsageRows,
} from "@/lib/components/context-usage/RollingContextParts";

const UNKNOWN_WINDOW_TITLE = "Context window unknown for this model";

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact" });
const compactFormat = (value: number) => compactNumber.format(value);

export function ContextUsageDisplay({
  aggregated,
  defaultOpen = false,
  onCompact,
}: {
  aggregated: FunctionReturnType<typeof api.logs.contextUsage>;
  defaultOpen?: boolean;
  onCompact?: () => void;
}) {
  if (!aggregated) return null;
  const { maxTokens } = aggregated;
  const overloaded =
    contextUsedRatio(aggregated.usedTokens, maxTokens) > CONTEXT_OVERLOAD_RATIO;
  const remainingLabel =
    maxTokens === null
      ? null
      : compactFormat(Math.max(0, maxTokens - aggregated.usedTokens));
  const autoCompact = contextCompactsAutomatically(aggregated.model);

  return (
    <ContextUsage
      {...(defaultOpen ? { open: true } : {})}
      usedTokens={aggregated.usedTokens}
      maxTokens={maxTokens ?? aggregated.usedTokens}
      usage={aggregated.usage}
      costs={aggregated.costs}
    >
      {maxTokens === null ? (
        <ContextUsageTrigger>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="context-meter"
            title={UNKNOWN_WINDOW_TITLE}
          >
            <span className="font-medium text-muted-foreground text-xs tabular-nums">
              —
            </span>
          </Button>
        </ContextUsageTrigger>
      ) : (
        <ContextUsageTrigger>
          <ContextMeterButton
            ratio={contextUsedRatio(aggregated.usedTokens, maxTokens)}
            className={overloaded ? "text-destructive" : undefined}
          />
        </ContextUsageTrigger>
      )}
      <ContextUsageContent data-testid="context-meter-popover">
        {maxTokens === null ? (
          <ContextUsageContentHeader>
            <div className="flex items-center justify-between gap-3 text-xs tabular-nums">
              <p title={UNKNOWN_WINDOW_TITLE}>—</p>
              <p className="font-mono text-muted-foreground">
                {compactFormat(aggregated.usedTokens)} used
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {UNKNOWN_WINDOW_TITLE}
            </p>
          </ContextUsageContentHeader>
        ) : (
          <ContextUsageContentHeader>
            <ContextMeterHeader
              usedTokens={aggregated.usedTokens}
              maxTokens={maxTokens}
            />
          </ContextUsageContentHeader>
        )}
        <ContextUsageContentBody className="space-y-1">
          <ContextUsageRows usage={aggregated.usage} />
        </ContextUsageContentBody>
        <div className="space-y-2 px-3 pb-3 text-2xs leading-4 text-muted-foreground">
          {remainingLabel === null ? null : (
            <p>
              {remainingLabel} tokens left
              {overloaded ? " · window is nearly full" : ""}
            </p>
          )}
          {autoCompact ? (
            <p>Context compacts automatically when needed.</p>
          ) : null}
          {onCompact ? (
            <button
              type="button"
              data-testid="context-meter-compact"
              className="inline-flex h-7 w-full items-center justify-center rounded-md border border-border bg-background text-xs text-foreground hover:bg-surface-secondary"
              onClick={onCompact}
            >
              Compact
            </button>
          ) : null}
        </div>
        <ContextUsageContentFooter>
          <ContextCostFooter totalUSD={aggregated.costs.totalUSD} />
        </ContextUsageContentFooter>
      </ContextUsageContent>
    </ContextUsage>
  );
}

export function OwnerContextUsage({
  repoId,
  owner,
  chatId,
}: {
  repoId: Id<"githubRepos">;
  owner: PrOwnerRef;
  chatId: Id<"sessionChats"> | undefined;
}) {
  const hideUsageDetails = useSimpleViewPart("usageDetails");
  const scope = contextUsageScope(
    owner.kind === "project" ? owner.projectId : undefined,
    chatId,
  );
  const usage = useQuery(
    api.logs.contextUsage,
    hideUsageDetails || scope === undefined ? "skip" : { repoId, scope },
  );
  if (hideUsageDetails) return null;
  return <ContextUsageDisplay aggregated={usage ?? null} />;
}
