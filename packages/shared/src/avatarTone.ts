import { userDisplayName, type UserInitialsFields } from "./components/userInitials";
import type { AccentColor } from "./themeTokens";

export interface AvatarTone {
  top: string;
  bottom: string;
  edge: string;
  text: string;
}

/** One tone per accent in Appearance settings; the Record type keeps the two lists in sync. */
export const AVATAR_TONES: Record<AccentColor, AvatarTone> = {
  zinc: { top: "#E4E4E7", bottom: "#A1A1AA", edge: "#71717A", text: "#18181B" },
  red: { top: "#F5B6AF", bottom: "#E2817A", edge: "#C66B65", text: "#6B1C1C" },
  orange: { top: "#F9CBA7", bottom: "#EE9A5E", edge: "#D6834A", text: "#6B2E0C" },
  amber: { top: "#F7E09C", bottom: "#F0B342", edge: "#DB9E31", text: "#573707" },
  yellow: { top: "#F6E7A0", bottom: "#E8C94A", edge: "#CCAE36", text: "#5A4508" },
  lime: { top: "#D8EDA8", bottom: "#A9CF62", edge: "#8FB44D", text: "#344A12" },
  green: { top: "#B9E6C6", bottom: "#6FC88D", edge: "#58AE76", text: "#164A2A" },
  emerald: { top: "#AEE3CF", bottom: "#5CBF9C", edge: "#47A585", text: "#0D4536" },
  teal: { top: "#A9E2DC", bottom: "#56BDB2", edge: "#42A298", text: "#114543" },
  cyan: { top: "#AEDFEA", bottom: "#5BBBD2", edge: "#45A0B7", text: "#0F4455" },
  sky: { top: "#B5D9F2", bottom: "#69B2E2", edge: "#5398C6", text: "#0E3F5E" },
  blue: { top: "#AFCEF8", bottom: "#6FA5EC", edge: "#5A8DD3", text: "#183E73" },
  indigo: { top: "#C4CAF6", bottom: "#8790E0", edge: "#7079C9", text: "#2B2A72" },
  violet: { top: "#CEC4FA", bottom: "#9E8DE6", edge: "#8774D2", text: "#36256B" },
  purple: { top: "#E2B8EC", bottom: "#C185D6", edge: "#A86DBF", text: "#55205F" },
  fuchsia: { top: "#EDC0F0", bottom: "#D589DC", edge: "#BC70C3", text: "#611A66" },
  pink: { top: "#F4BCD1", bottom: "#DE87A8", edge: "#C46E91", text: "#681B3D" },
  rose: { top: "#F5BFC8", bottom: "#E38492", edge: "#C86C7B", text: "#6E1427" },
  slate: { top: "#E2E8F0", bottom: "#94A3B8", edge: "#64748B", text: "#0F172A" },
  gray: { top: "#E5E7EB", bottom: "#9CA3AF", edge: "#6B7280", text: "#111827" },
  neutral: { top: "#E5E5E5", bottom: "#A3A3A3", edge: "#737373", text: "#171717" },
  stone: { top: "#E7E5E4", bottom: "#A8A29E", edge: "#78716C", text: "#1C1917" },
  taupe: { top: "#E6DFDA", bottom: "#B3A69C", edge: "#8F8176", text: "#3A302A" },
  mauve: { top: "#E7DFE8", bottom: "#B5A6B8", edge: "#927F95", text: "#3D3140" },
  mist: { top: "#DCE4EA", bottom: "#A1B2C0", edge: "#7D90A0", text: "#2B3A46" },
  olive: { top: "#E3E6D6", bottom: "#ADB492", edge: "#8A9170", text: "#363A25" },
};

const TONES = Object.values(AVATAR_TONES);

/** For avatars with no known person, and for "+N" overflow counts. */
export const NEUTRAL_AVATAR_TONE: AvatarTone = {
  top: "#CDD0D6",
  bottom: "#9FA3AC",
  edge: "#878B94",
  text: "#2E3137",
};

function firstNameTone(name: string): AvatarTone {
  const key = name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!key) return NEUTRAL_AVATAR_TONE;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) | 0;
  return TONES[Math.abs(hash) % TONES.length] ?? NEUTRAL_AVATAR_TONE;
}

/**
 * The accent the person picked in Appearance settings. Zinc is the default, so
 * it counts as "not picked" and the name decides, or most avatars would be grey.
 */
export function avatarTone(user: UserInitialsFields): AvatarTone {
  if (user.accentColor && user.accentColor !== "zinc") {
    return AVATAR_TONES[user.accentColor];
  }
  return firstNameTone(userDisplayName(user) || (user.email ?? ""));
}

export function isAvatarAccent(value: string): value is AccentColor {
  return Object.hasOwn(AVATAR_TONES, value);
}

/** CSS background, glass edge and embossed text for a tone; web and phone both accept these strings. */
export function avatarToneStyle(tone: AvatarTone) {
  return {
    backgroundImage: `linear-gradient(to bottom, ${tone.top}, ${tone.bottom})`,
    boxShadow: [
      `inset 0 0 0 1px ${tone.edge}b3`,
      "inset 0 0 1.5px 1.5px rgb(255 255 255 / 0.2)",
      "inset 0 2px 1px -1px rgb(255 255 255 / 0.5)",
      `0 2px 6px -1px ${tone.bottom}99`,
    ].join(", "),
    color: tone.text,
  };
}

export const AVATAR_TEXT_EMBOSS = {
  color: "rgb(255 255 255 / 0.4)",
  offsetY: 0.5,
};

export type Presence =
  | { kind: "online" }
  | { kind: "away"; lastSeenAt: number }
  | { kind: "offline" };

export const PRESENCE_ONLINE_MS = 120_000;

export function presenceOf(lastSeenAt: number | null | undefined, now: number): Presence {
  if (!lastSeenAt) return { kind: "offline" };
  if (now - lastSeenAt < PRESENCE_ONLINE_MS) return { kind: "online" };
  return { kind: "away", lastSeenAt };
}

export const PRESENCE_DOT_COLOR: Record<Presence["kind"], string> = {
  online: "#13976A",
  away: "#E8890C",
  offline: "#8E9097",
};
