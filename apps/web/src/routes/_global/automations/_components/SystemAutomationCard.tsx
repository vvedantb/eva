import { Link } from "@tanstack/react-router";
import {
  cn,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Surface,
} from "@vvedantb/ui";
import {
  IconArrowRight,
  IconBolt,
  IconBook,
  IconBug,
  IconEye,
  IconFileText,
  IconAt,
  IconMessageCircle,
  IconMoon,
  IconRadioactive,
  IconRocket,
  IconSitemap,
  IconSparkles,
  IconTestPipe,
  IconTicket,
  IconTool,
  IconTrash,
} from "@tabler/icons-react";
import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import type { Icon } from "@tabler/icons-react";
import {
  describeTrigger,
  type HubAutomation,
} from "@eva/shared/automations";
import { AppLogo } from "@/lib/components/AppLogo";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

const ENTRY_ICONS: Record<string, Icon> = {
  "daily-standup": IconFileText,
  "find-critical-bugs": IconBug,
  "add-test-coverage": IconTestPipe,
  "generate-docs": IconBook,
  "improve-code-structure": IconSitemap,
  "thermo-nuclear-code-review": IconRadioactive,
  "ci-autofix": IconTool,
  "review-responder": IconMessageCircle,
  "mention-responder": IconAt,
  "deploy-failure-fix": IconRocket,
  "issue-to-task": IconTicket,
  "memory-dreaming": IconMoon,
};

type SystemEntry = FunctionReturnType<
  typeof api.automations.listSystemAutomations
>[number];

export type HubEntry = HubAutomation<RepoWithLogo, SystemEntry>;

interface SystemAutomationCardProps {
  automation: HubEntry;
  oneApp: boolean;
  onInstall: (app: RepoWithLogo) => void;
  onUninstall: (app: RepoWithLogo) => void;
}

export function SystemAutomationCard({
  automation,
  oneApp,
  onInstall,
  onUninstall,
}: SystemAutomationCardProps) {
  const { entry, installs, missing } = automation;
  const installed = installs.length > 0;
  const eventText = describeTrigger(entry.trigger);
  const EntryIcon = ENTRY_ICONS[entry.key] ?? IconSparkles;

  return (
    <Surface
      density="none"
      className={cn(
        "group flex h-full flex-col overflow-hidden transition-colors",
        installed ? "bg-card" : "bg-card hover:bg-surface-secondary/40",
      )}
    >
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors",
              installed
                ? "bg-primary/10 text-primary"
                : "bg-surface-secondary text-muted-foreground",
            )}
          >
            <EntryIcon size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-medium leading-tight">
              {entry.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {entry.blurb}
            </p>
          </div>
        </div>

        {(entry.readOnly || eventText !== null) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {eventText !== null && <Chip icon={IconBolt}>{eventText}</Chip>}
            {entry.readOnly && <Chip icon={IconEye}>Report only</Chip>}
          </div>
        )}
      </div>

      <div className="flex min-h-13 items-center gap-2 border-t border-border bg-surface-secondary/30 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
          {installs.map(({ app, entry: copy }) => (
            <AppTagMenu
              key={app._id}
              app={app}
              numId={copy.numId}
              onUninstall={() => onUninstall(app)}
            />
          ))}
        </div>
        <InstallButton
          missing={missing}
          oneApp={oneApp}
          onInstall={onInstall}
        />
      </div>
    </Surface>
  );
}

function AppTagMenu({
  app,
  numId,
  onUninstall,
}: {
  app: RepoWithLogo;
  numId: number | null;
  onUninstall: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="secondary" className="gap-1.5">
          <AppLogo repo={app} size={12} />
          {repoDisplayLabel(app)}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {numId !== null && (
          <DropdownMenuItem asChild>
            <Link
              to={toInternalRepoHref(
                `${repoBasePaths(app)[0]}/automations/${numId}`,
              )}
            >
              <IconArrowRight size={14} />
              Open
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="gap-2" onSelect={onUninstall}>
          <IconTrash size={14} />
          Uninstall
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function InstallButton({
  missing,
  oneApp,
  onInstall,
}: {
  missing: RepoWithLogo[];
  oneApp: boolean;
  onInstall: (app: RepoWithLogo) => void;
}) {
  const [first] = missing;
  if (first === undefined) return null;
  if (oneApp) {
    return (
      <Button size="sm" onClick={() => onInstall(first)}>
        Install
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">Install</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {missing.map((app) => (
          <DropdownMenuItem
            key={app._id}
            className="gap-2"
            onSelect={() => onInstall(app)}
          >
            <AppLogo repo={app} size={16} />
            {repoDisplayLabel(app)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chip({ icon: ChipIcon, children }: { icon: Icon; children: string }) {
  return (
    <span className="flex items-center gap-1 rounded-full bg-surface-secondary px-2 py-0.5 text-2xs text-muted-foreground">
      <ChipIcon size={12} className="shrink-0" />
      {children}
    </span>
  );
}
