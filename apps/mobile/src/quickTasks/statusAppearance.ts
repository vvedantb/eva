import type { BoardColumn } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconCircle,
  IconCircleCheck,
  IconClock,
  IconEye,
  type IconProps,
} from "@tabler/icons-react-native";
import type { ComponentType } from "react";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { Scheme } from "@/ui/theme";

const STATUS_ICONS: Record<BoardColumn, ComponentType<IconProps>> = {
  todo: IconCircle,
  in_progress: IconClock,
  in_review: IconEye,
  done: IconCircleCheck,
};

export function statusAppearance(status: BoardColumn, scheme: Scheme) {
  const theme = EVA_THEME[scheme];
  const colours: Record<BoardColumn, { text: string; bar: string; bg: string }> = {
    todo: { text: theme.mutedForeground, bar: withAlpha(theme.foreground, 0.5), bg: theme.secondary },
    in_progress: { text: theme.statusProgress, bar: theme.statusProgressBar, bg: theme.statusProgressBg },
    in_review: { text: theme.statusCodeReview, bar: theme.statusCodeReviewBar, bg: theme.statusCodeReviewBg },
    done: { text: theme.statusDone, bar: theme.statusDoneBar, bg: theme.statusDoneBg },
  };
  return { icon: STATUS_ICONS[status], ...colours[status] };
}
