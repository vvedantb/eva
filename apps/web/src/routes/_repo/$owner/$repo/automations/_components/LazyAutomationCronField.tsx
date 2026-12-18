import { lazy, Suspense, type ComponentProps } from "react";
import type { AutomationCronField } from "./AutomationCronField";

const CronField = lazy(() =>
  import("./AutomationCronField").then((m) => ({
    default: m.AutomationCronField,
  })),
);

export function LazyAutomationCronField(
  props: ComponentProps<typeof AutomationCronField>,
) {
  return (
    <Suspense fallback={null}>
      <CronField {...props} />
    </Suspense>
  );
}
