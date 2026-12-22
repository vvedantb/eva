import type { DisplayTaskStatus } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconCircle,
  IconCircleCheck,
  IconCircleX,
  IconClipboardCheck,
  IconClock,
  IconEye,
  type IconProps,
} from "@tabler/icons-react-native";
import type { ComponentType } from "react";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { Scheme } from "@/ui/theme";

const STATUS_ICONS: Record<DisplayTaskStatus, ComponentType<IconProps>> = {
  todo: IconCircle,
  in_progress: IconClock,
  business_review: IconClipboardCheck,
  code_review: IconEye,
  done: IconCircleCheck,
  cancelled: IconCircleX,
};

export function statusAppearance(status: DisplayTaskStatus, scheme: Scheme) {
  const theme = EVA_THEME[scheme];
  const colours: Record<DisplayTaskStatus, { text: string; bar: string; bg: string }> = {
    todo: { text: theme.mutedForeground, bar: withAlpha(theme.foreground, 0.5), bg: theme.secondary },
    in_progress: { text: theme.statusProgress, bar: theme.statusProgressBar, bg: theme.statusProgressBg },
    business_review: { text: theme.statusBusinessReview, bar: theme.statusBusinessReviewBar, bg: theme.statusBusinessReviewBg },
    code_review: { text: theme.statusCodeReview, bar: theme.statusCodeReviewBar, bg: theme.statusCodeReviewBg },
    done: { text: theme.statusDone, bar: theme.statusDoneBar, bg: theme.statusDoneBg },
    cancelled: { text: theme.statusCancelled, bar: theme.statusCancelledBar, bg: theme.statusCancelledBg },
  };
  return { icon: STATUS_ICONS[status], ...colours[status] };
}
