import { useDisablePageMotion } from "@vvedantb/ui";

export const CHART_ANIMATION = {
  duration: 320,
  easing: "easeOutQuart",
} as const;

export function useChartAnimation(): typeof CHART_ANIMATION | false {
  return useDisablePageMotion() ? false : CHART_ANIMATION;
}
