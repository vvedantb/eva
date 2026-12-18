import {
  IconCoin,
  IconDatabase,
  IconPigMoney,
  IconArrowDownToArc,
  IconArrowUpFromArc,
  IconStack2,
  IconGitMerge,
} from "@tabler/icons-react";
import { Kpi, KpiGroup } from "@/lib/components/analytics/Kpi";
import {
  formatCostPerMergedPr,
  usageOverviewNotes,
} from "@eva/shared/usageFormat";
import { formatCost, formatTokens } from "../_utils";

interface UsageOverviewTotals {
  costUsd: number;
  cacheSavingsUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  completions: number;
  unpricedCompletions: number;
}

interface UsageOverviewProps {
  title: string;
  totals: UsageOverviewTotals;
  prsMerged: number;
  truncated: boolean;
}

/**
 * Period headline for the Usage overview: spend first, then the token and
 * cache figures that explain it. Cache savings is what the cache-read tokens
 * would have cost at the model's input rate minus what they did cost — it is
 * only summed for models with a published rate, hence the unpriced footnote.
 * Cost per merged PR divides all spend by the Impact tab's PRs merged.
 */
export function UsageOverview({
  title,
  totals,
  prsMerged,
  truncated,
}: UsageOverviewProps) {
  const notes = usageOverviewNotes(totals, truncated);

  return (
    <section className="flex flex-col gap-3 px-4">
      <h3 className="text-balance text-sm font-medium text-foreground">
        {title}
      </h3>
      <KpiGroup className="lg:grid-cols-3">
        <Kpi
          icon={IconCoin}
          label="Spend"
          value={formatCost(totals.costUsd)}
          subtitle="API-equivalent cost in USD"
          size="lg"
        />
        <Kpi
          icon={IconGitMerge}
          label="Cost per merged PR"
          value={formatCostPerMergedPr(totals.costUsd, prsMerged)}
          subtitle={`${prsMerged} PRs merged`}
        />
        <Kpi
          icon={IconPigMoney}
          label="Cache savings"
          value={formatCost(totals.cacheSavingsUsd)}
          subtitle="Versus paying the input rate on cache reads"
        />
      </KpiGroup>
      <KpiGroup>
        <Kpi
          icon={IconStack2}
          label="Completions"
          value={totals.completions.toLocaleString("en-GB")}
        />
        <Kpi
          icon={IconArrowDownToArc}
          label="Input tokens"
          value={formatTokens(totals.inputTokens)}
        />
        <Kpi
          icon={IconArrowUpFromArc}
          label="Output tokens"
          value={formatTokens(totals.outputTokens)}
        />
        <Kpi
          icon={IconDatabase}
          label="Cache reads"
          value={formatTokens(totals.cacheReadTokens)}
        />
      </KpiGroup>
      {notes.length > 0 ? (
        <p className="text-xs text-pretty text-muted-foreground">
          {notes.join(" ")}
        </p>
      ) : null}
    </section>
  );
}
