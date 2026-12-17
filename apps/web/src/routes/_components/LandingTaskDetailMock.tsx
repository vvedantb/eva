import {
  cn,
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  ActivityTasks,
  Badge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@vvedantb/ui";
import { TaskStatusBadge } from "@/lib/components/tasks/TaskStatusBadge";
import {
  TASK_DETAIL_TAB_LIST_CLASS,
  TASK_DETAIL_TAB_TRIGGER_CLASS,
} from "@/lib/components/tasks/_components/task-detail-constants";
import {
  LANDING_MOCK_REPO,
  LANDING_MOCK_RUN_STEPS,
  LANDING_MOCK_TASK_NUMBER,
  LANDING_MOCK_TASK_TITLE,
} from "./landingTaskDetailFixtures";

const MOCK_RUN_ID = "landing-mock-run";

function LandingMockAvatar({
  initials,
  className,
}: {
  initials: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-3xs font-medium text-primary",
        className,
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}

/** Static task-detail frame using real Eva tab, badge, run, and activity-step UI. */
export function LandingTaskDetailMock() {
  return (
    <div className="landing-mock-frame overflow-hidden rounded-2xl bg-surface-secondary/40 p-1.5">
      <div className="flex items-center justify-between gap-3 bg-surface-secondary/30 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1" aria-hidden>
            <span className="size-2 rounded-full bg-foreground/15" />
            <span className="size-2 rounded-full bg-foreground/15" />
            <span className="size-2 rounded-full bg-foreground/15" />
          </div>
          <span className="truncate font-mono text-3xs text-muted-foreground">
            {LANDING_MOCK_REPO}
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className="truncate font-mono text-3xs tabular-nums text-muted-foreground/80">
            QT-{LANDING_MOCK_TASK_NUMBER}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="landing-pulse-dot size-1.5 rounded-full bg-emerald-500"
            aria-hidden
          />
          <span className="text-3xs font-medium text-muted-foreground">
            Sandbox live
          </span>
        </div>
      </div>

      <div className="landing-mock-body space-y-4 rounded-lg bg-background p-4 sm:p-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-balance text-base font-medium text-foreground sm:text-lg sm:tracking-tight">
              {LANDING_MOCK_TASK_TITLE}
            </h2>
            <TaskStatusBadge status="code_review" />
          </div>
          <p className="text-pretty text-xs text-muted-foreground">
            Branch{" "}
            <span className="font-mono text-foreground/80">
              fix/checkout-postcode
            </span>{" "}
            · PR #142 open
          </p>
        </div>

        <Tabs value="activity" className="w-full">
          <TabsList variant="segmented" className={TASK_DETAIL_TAB_LIST_CLASS}>
            <TabsTrigger
              value="activity"
              className={TASK_DETAIL_TAB_TRIGGER_CLASS}
            >
              Activity
            </TabsTrigger>
          </TabsList>

          <TabsContent value="activity" className="mt-4 space-y-4">
            <LandingMockSystemAlert />

            <Accordion type="multiple" defaultValue={[MOCK_RUN_ID]}>
              <AccordionItem
                value={MOCK_RUN_ID}
                className="rounded-surface bg-surface-secondary/40 px-3"
              >
                <AccordionTrigger className="hover:no-underline">
                  <div className="mr-2 flex min-w-0 flex-1 items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <LandingMockAvatar
                        initials="YO"
                        className="size-6 text-[9px]"
                      />
                      <span className="truncate text-xs font-medium text-foreground">
                        You
                      </span>
                      <Badge variant="success">made changes</Badge>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        4m 12s
                      </span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      12m ago
                    </span>
                  </div>
                </AccordionTrigger>
                <AccordionContent>
                  <ActivityTasks
                    steps={LANDING_MOCK_RUN_STEPS}
                    name="Eva"
                    duration="4m 12s"
                    className="pt-1"
                  />
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function LandingMockSystemAlert() {
  return (
    <div className="flex items-center gap-3 py-1">
      <div className="h-px flex-1 bg-border" />
      <span className="max-w-[85%] truncate text-center text-xs font-medium text-muted-foreground sm:max-w-none">
        GitHub opened pull request #142
        <span className="ml-1.5 font-normal text-muted-foreground/70">
          · 12m
        </span>
      </span>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

