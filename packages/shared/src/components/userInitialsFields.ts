import type { AccentColor } from "../themeTokens";
import type { UserNameFields } from "./userInitials";

export interface UserInitialsFields extends UserNameFields {
  accentColor?: AccentColor | null;
}
