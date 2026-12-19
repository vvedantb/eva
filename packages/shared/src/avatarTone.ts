export interface AvatarTone {
  top: string;
  bottom: string;
  edge: string;
  text: string;
}

const TONES = [
  { top: "#AFCEF8", bottom: "#6FA5EC", edge: "#5A8DD3", text: "#183E73" },
  { top: "#CEC4FA", bottom: "#9E8DE6", edge: "#8774D2", text: "#36256B" },
  { top: "#E2B8EC", bottom: "#C185D6", edge: "#A86DBF", text: "#55205F" },
  { top: "#F4BCD1", bottom: "#DE87A8", edge: "#C46E91", text: "#681B3D" },
  { top: "#F5B6AF", bottom: "#E2817A", edge: "#C66B65", text: "#6B1C1C" },
  { top: "#F7E09C", bottom: "#F0B342", edge: "#DB9E31", text: "#573707" },
] as const satisfies readonly AvatarTone[];

/** For avatars with no known person, and for "+N" overflow counts. */
export const NEUTRAL_AVATAR_TONE: AvatarTone = {
  top: "#CDD0D6",
  bottom: "#9FA3AC",
  edge: "#878B94",
  text: "#2E3137",
};

/** Same first name, same colour, on every surface (some only know the first name). */
export function avatarTone(name: string): AvatarTone {
  const key = name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!key) return NEUTRAL_AVATAR_TONE;
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) | 0;
  return TONES[Math.abs(hash) % TONES.length] ?? NEUTRAL_AVATAR_TONE;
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
