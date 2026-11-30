import { EmptyState } from "@vvedantb/ui";
import {
  IconFileText,
  IconGitPullRequest,
  type Icon,
} from "@tabler/icons-react";
import { OpenNavigationButton } from "@/lib/components/sidebar/OpenNavigationButton";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";

const EMPTY_STATE: Record<
  RailSection,
  { icon: Icon; title: string; browse: string }
> = {
  docs: {
    icon: IconFileText,
    title: "Select a document to view",
    browse: "Browse documents",
  },
  reviews: {
    icon: IconGitPullRequest,
    title: "Select a pull request to review",
    browse: "Browse pull requests",
  },
  "testing-arena": {
    icon: IconFileText,
    title: "Select a document to test",
    browse: "Browse documents",
  },
};

/** Index page for a rail section inside one app, e.g. `/owner/repo/docs`. */
export function RailSectionEmptyState({ section }: { section: RailSection }) {
  const { icon, title, browse } = EMPTY_STATE[section];
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center">
      <EmptyState.Root>
        <EmptyState.Icon icon={icon} size={24} />
        <EmptyState.Title>{title}</EmptyState.Title>
        <EmptyState.Actions>
          <OpenNavigationButton label={browse} className="mt-6" />
        </EmptyState.Actions>
      </EmptyState.Root>
    </div>
  );
}
