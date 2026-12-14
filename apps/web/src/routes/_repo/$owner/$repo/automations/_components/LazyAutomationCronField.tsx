import { lazy, Suspense, type ComponentProps } from "react";
import type { AutomationCronField } from "./AutomationCronField";

const CronField = lazy(() =>
  import("./AutomationCronField").then((m) => ({
    default: m.AutomationCronField,
  })),
);

/**
 * `AutomationCronField` in its own chunk: its live preview pulls in cronstrue,
 * cron-parser and luxon, and it sits in Settings, not on first paint.
 */
export function LazyAutomationCronField(
  props: ComponentProps<typeof AutomationCronField>,
) {
  return (
    <Suspense fallback={null}>
      <CronField {...props} />
    </Suspense>
  );
}
