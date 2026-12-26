import { z } from "zod";

export const profileIdSchema = z.enum(["evalucom", "personal"]);
export type ProfileId = z.infer<typeof profileIdSchema>;

export const DEFAULT_PROFILE_ID: ProfileId = "evalucom";

export const SSO_SCHEME = "eva";
export const SSO_PATH = "sso-callback";

export type EnvProfile = {
  id: ProfileId;
  label: string;
  clerkPublishableKey: string;
  convexUrl: string;
  webUrl: string;
};

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing ${name}. Copy apps/mobile/.env.example to .env.local.`);
  return value;
}

export const PROFILES: Record<ProfileId, EnvProfile> = {
  evalucom: {
    id: "evalucom",
    label: "Evalucom",
    clerkPublishableKey: required("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY),
    convexUrl: required("EXPO_PUBLIC_CONVEX_URL", process.env.EXPO_PUBLIC_CONVEX_URL),
    webUrl: required("EXPO_PUBLIC_WEB_URL", process.env.EXPO_PUBLIC_WEB_URL).replace(/\/$/, ""),
  },
  personal: {
    id: "personal",
    label: "Personal",
    clerkPublishableKey: "pk_live_Y2xlcmsucHJvamVjdHYudWsk",
    convexUrl: "https://dazzling-dogfish-581.eu-west-1.convex.cloud",
    webUrl: "https://eva.projectv.uk",
  },
};

export function parseProfileId(raw: string | null): ProfileId {
  const parsed = profileIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_PROFILE_ID;
}

let active = PROFILES[DEFAULT_PROFILE_ID];

// Live bindings: read these when you use them, never copy them at module load.
export let PUBLISHABLE_KEY = active.clerkPublishableKey;
export let CONVEX_URL = active.convexUrl;
export let WEB_URL = active.webUrl;

export function getActiveProfile(): EnvProfile {
  return active;
}

export function setActiveProfile(id: ProfileId): EnvProfile {
  active = PROFILES[id];
  PUBLISHABLE_KEY = active.clerkPublishableKey;
  CONVEX_URL = active.convexUrl;
  WEB_URL = active.webUrl;
  return active;
}
