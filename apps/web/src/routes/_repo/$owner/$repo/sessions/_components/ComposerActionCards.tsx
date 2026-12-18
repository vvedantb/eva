import type { ComponentType } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { standupEntryHeading } from "@eva/shared";
import { Button, Surface } from "@vvedantb/ui";
import { IconSunrise } from "@tabler/icons-react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

type ActionCard = {
  key: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  title: string;
  action: string;
  href: string;
};

/**
 * Suggested next step under the sessions empty state: Today (this app picked)
 * while the Daily standup is on. It reuses the rail badge's
 * `standupStatus` query, so the card and the badge agree on unread; it stays
 * after the standup is read and only its copy changes.
 */
export function ComposerActionCards() {
  const { repoId } = useRepo();
  const status = useQuery(api.today.standupStatus, { repoId });

  const cards: ActionCard[] = [];
  if (status?.enabled === true) {
    cards.push({
      key: "today",
      icon: IconSunrise,
      title:
        status.unreadAt === null
          ? "Today"
          : `New standup · ${standupEntryHeading(status.unreadAt)}`,
      action: status.unreadAt === null ? "View Today" : "Open Today",
      href: `/today?app=${repoId}`,
    });
  }
  if (cards.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 px-6 sm:flex-row md:px-8">
      {cards.map((card) => (
        <Surface
          key={card.key}
          density="tight"
          className="flex min-w-0 items-center gap-2.5 py-1.5 pr-1.5 pl-3 sm:flex-1 sm:basis-0"
        >
          <card.icon size={16} className="shrink-0 text-muted-foreground" />
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {card.title}
          </p>
          <Button asChild size="xs" variant="secondary" className="shrink-0">
            <Link {...hrefToNavigateOptions(card.href)}>{card.action}</Link>
          </Button>
        </Surface>
      ))}
    </div>
  );
}
