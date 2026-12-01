import { NEUTRAL_CHANNELS } from "@vvedantb/native-ui/theme";
import { vars } from "nativewind";

/**
 * The kit's Neutral palette as NativeWind class variables (`r g b` channels).
 * The root layout sets them on a view over the app while Neutral is on, so
 * classes follow it. The kit's theme store only repaints the JS colours.
 */
export const NEUTRAL_CLASS_VARS = vars({
  "--background": NEUTRAL_CHANNELS.background,
  "--foreground": NEUTRAL_CHANNELS.foreground,
  "--muted": NEUTRAL_CHANNELS.muted,
  "--border": NEUTRAL_CHANNELS.border,
  "--separator": NEUTRAL_CHANNELS.surfaceSecondary,
  "--surface": NEUTRAL_CHANNELS.surface,
  "--surface-card": NEUTRAL_CHANNELS.surface,
  "--surface-secondary": NEUTRAL_CHANNELS.surfaceSecondary,
  "--surface-tertiary": NEUTRAL_CHANNELS.surfaceTertiary,
  "--default": NEUTRAL_CHANNELS.surfaceTertiary,
  "--overlay": NEUTRAL_CHANNELS.surface,
  "--segment": NEUTRAL_CHANNELS.surfaceTertiary,
});
