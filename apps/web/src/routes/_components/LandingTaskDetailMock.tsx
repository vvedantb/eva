// design-check-ignore-file — Lutz Ultra Silk hero mock: exact hex/radius/glass from 02-eva.html
import {
  IconCheck,
  IconEdit,
  IconEye,
  IconFileText,
  IconTerminal2,
} from "@tabler/icons-react";
import { Badge, cn } from "@vvedantb/ui";
import {
  LANDING_MOCK_REPO,
  LANDING_MOCK_RUN_STEPS,
  LANDING_MOCK_TASK_NUMBER,
  LANDING_MOCK_TASK_TITLE,
} from "./landingTaskDetailFixtures";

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
        "flex size-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-[9px] font-medium text-neutral-200",
        className,
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}

const STEP_ICONS = {
  read: IconFileText,
  edit: IconEdit,
  bash: IconTerminal2,
} as const;

function stepIcon(type: string) {
  if (type === "read" || type === "edit" || type === "bash") {
    return STEP_ICONS[type];
  }
  return IconFileText;
}

export function LandingTaskDetailMock() {
  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-t-[18px] bg-[#060606] px-3 py-2 dark:bg-transparent">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1" aria-hidden>
            <span className="size-2 rounded-full bg-white/15" />
            <span className="size-2 rounded-full bg-white/15" />
            <span className="size-2 rounded-full bg-white/15" />
          </div>
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {LANDING_MOCK_REPO}
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className="truncate font-mono text-[11px] tabular-nums text-muted-foreground/80">
            SES-{LANDING_MOCK_TASK_NUMBER}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className="landing-pulse-dot size-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.67)]"
            aria-hidden
          />
          <span className="text-[11px] font-medium text-muted-foreground">
            Sandbox live
          </span>
        </div>
      </div>

      <div className="space-y-4 rounded-[18px] bg-[#060606] px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-balance text-base font-medium text-foreground sm:text-lg sm:tracking-tight">
              {LANDING_MOCK_TASK_TITLE}
            </h2>
            <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-[#3b1a59] px-2.5 text-xs font-medium text-[#c084fc]">
              <IconEye size={13} stroke={2} aria-hidden />
              Code Review
            </span>
          </div>
          <p className="mt-2 text-pretty text-xs text-muted-foreground">
            Branch{" "}
            <span className="font-mono font-normal text-neutral-300">
              fix/checkout-postcode
            </span>{" "}
            · PR #142 open
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-[1.18fr_1fr]">
          <div className="space-y-3">
            <div className="rounded-[14px] bg-[#26262666] p-3">
              <div className="flex h-[34px] items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
                  <LandingMockAvatar
                    initials="YO"
                    className="size-6 text-[9px]"
                  />
                  <span className="font-medium text-foreground">You</span>
                  <Badge variant="success" className="h-[22px] text-[11px]">
                    made changes
                  </Badge>
                  <span className="tabular-nums text-muted-foreground">
                    4m 12s
                  </span>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  12m ago
                </span>
              </div>

              <div className="space-y-0 py-1">
                {LANDING_MOCK_RUN_STEPS.map((step) => {
                  const Icon = stepIcon(step.type);
                  return (
                    <div
                      key={`${step.label}-${step.detail}`}
                      className="flex h-[30px] items-center gap-2.5 text-xs text-muted-foreground"
                    >
                      <Icon
                        size={15}
                        className="shrink-0 text-[#8a8a8a]"
                        aria-hidden
                      />
                      <span className="font-medium text-neutral-200">
                        {step.label}
                      </span>
                      <span className="truncate font-mono text-[11px] text-[#bdbdbd]">
                        {step.detail}
                      </span>
                      <IconCheck
                        size={15}
                        className="ml-auto shrink-0 text-emerald-400"
                        aria-hidden
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <LandingMockSystemAlert />
          </div>

          <div className="rounded-[14px] bg-[#26262666] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <LandingMockAvatar initials="AK" />
                <span className="text-[13px] font-medium text-foreground">
                  Alex Kim
                </span>
              </div>
              <span className="text-xs text-muted-foreground">1h ago</span>
            </div>
            <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">
              Can we tighten the error copy when the postcode format is invalid?
            </p>

            <div className="mt-3 flex gap-2 border-t border-white/[0.05] pt-3 pl-4">
              <LandingMockAvatar initials="YO" className="size-6 text-[9px]" />
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-foreground">You</span>
                  <span className="text-muted-foreground">45m ago</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  On it — queued a session for Eva.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function LandingMockSystemAlert() {
  return (
    <div className="flex items-center gap-3 py-1 text-[11px] font-medium text-muted-foreground">
      <div className="h-px flex-1 bg-[#2b2b2b]" />
      <span className="max-w-[85%] truncate text-center sm:max-w-none">
        GitHub opened pull request #142
        <span className="ml-1.5 font-normal opacity-60">· 12m</span>
      </span>
      <div className="h-px flex-1 bg-[#2b2b2b]" />
    </div>
  );
}
