import { Link } from "@tanstack/react-router";
import {
  cn,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Surface,
  tokenTransition,
} from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import {
  IconArrowRight,
  IconBolt,
  IconBook,
  IconBug,
  IconCheck,
  IconClock,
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
} from "@tabler/icons-react";
import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import type { Icon } from "@tabler/icons-react";
import {
  describeCron,
  describeTrigger,
  type HubAutomation,
} from "@eva/shared/automations";
import { AppLogo } from "@/lib/components/AppLogo";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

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
  /** Whether the Hub shows a single app, so the card need not name it. */
  oneApp: boolean;
  onInstall: (app: RepoWithLogo) => void;
  onUninstall: (app: RepoWithLogo) => void;
}

const automationHref = (app: RepoWithLogo, numId: number): string =>
  `${repoBasePaths(app)[0]}/automations/${numId}`;

export function SystemAutomationCard({
  automation,
  oneApp,
  onInstall,
  onUninstall,
}: SystemAutomationCardProps) {
  const { entry, installs, missing } = automation;
  const installed = installs.length > 0;
  /** The one app's copy, whose schedule and buttons the card can show. */
  const only = oneApp ? installs[0] : undefined;
  const schedule = describeCron(only?.entry.cronSchedule ?? entry.cronSchedule);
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

        {(only !== undefined || entry.readOnly || eventText !== null) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {eventText !== null ? (
              <Chip icon={IconBolt}>{eventText}</Chip>
            ) : (
              only !== undefined && (
                <Chip icon={IconClock}>
                  {schedule.valid ? schedule.text : only.entry.cronSchedule}
                </Chip>
              )
            )}
            {entry.readOnly && <Chip icon={IconEye}>Report only</Chip>}
          </div>
        )}
      </div>

      <div className="flex min-h-13 items-center justify-between gap-2 border-t border-border bg-surface-secondary/30 px-4 py-2.5">
        <AnimatePresence mode="wait" initial={false}>
          {only !== undefined ? (
            <m.div
              key="installed"
              className="flex w-full items-center justify-between gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              <span className="flex items-center gap-1.5 text-2xs font-medium text-success">
                <IconCheck size={13} />
                Installed
              </span>
              <div className="flex items-center gap-1">
                {only.entry.numId !== null && (
                  <Link
                    to={automationHref(only.app, only.entry.numId)}
                    className="max-sm:hit-target flex items-center gap-1 rounded-menu-item px-2 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground"
                  >
                    Open
                    <IconArrowRight size={12} />
                  </Link>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onUninstall(only.app)}
                >
                  Uninstall
                </Button>
              </div>
            </m.div>
          ) : (
            <m.div
              key="available"
              className="flex w-full items-center gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                {installs.map(({ app, entry: copy }) =>
                  copy.numId === null ? null : (
                    <Link
                      key={app._id}
                      to={automationHref(app, copy.numId)}
                      className="max-sm:hit-target flex items-center gap-1.5 rounded-full bg-surface-secondary px-2 py-1 text-2xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <AppLogo repo={app} size={12} />
                      {repoDisplayLabel(app)}
                    </Link>
                  ),
                )}
              </div>
              <InstallButton
                missing={missing}
                oneApp={oneApp}
                onInstall={onInstall}
              />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </Surface>
  );
}

/** Installs straight into the only app, else asks which one. */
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
