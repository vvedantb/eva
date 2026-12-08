import { neutralClassVars } from "@vvedantb/native-ui/theme";

/**
 * The kit's Neutral palette as NativeWind class variables (`r g b` channels).
 * The root layout sets them on a view over the app while Neutral is on, so
 * classes follow it. The kit's theme store only repaints the JS colours.
 */
export const NEUTRAL_CLASS_VARS = neutralClassVars(
  {
    "--background": "background",
    "--foreground": "foreground",
    "--muted": "muted",
    "--border": "border",
    "--separator": "surfaceSecondary",
    "--surface": "surface",
    "--surface-card": "surface",
    "--surface-secondary": "surfaceSecondary",
    "--surface-tertiary": "surfaceTertiary",
    "--default": "surfaceTertiary",
    "--overlay": "surface",
    "--segment": "surfaceTertiary",
  },
  "rgb",
);
