import { VercelLogo } from "@/lib/components/ui/providerLogos";
import { IconServer as ServerLogo } from "@tabler/icons-react";
import type { EnvVarSlotEntry } from "./envVarSlotTypes";

export const INFRA_ENV_VARS: ReadonlyArray<EnvVarSlotEntry> = [
  {
    id: "vercel-token",
    label: "Vercel token",
    primaryKey: "VERCEL_TOKEN",
    matchKeys: ["VERCEL_TOKEN"],
    Logo: VercelLogo,
    hint: "Vercel access token. Shared at team level; inherited by all repos.",
    placeholder: "...",
    multiline: false,
  },
  {
    id: "vercel-team",
    label: "Vercel team",
    primaryKey: "VERCEL_TEAM_ID",
    matchKeys: ["VERCEL_TEAM_ID"],
    Logo: VercelLogo,
    hint: "Vercel team id (team_...). Shared at team level.",
    placeholder: "team_...",
    multiline: false,
  },
  {
    id: "vercel-project",
    label: "Vercel project",
    primaryKey: "VERCEL_PROJECT_ID",
    matchKeys: ["VERCEL_PROJECT_ID"],
    Logo: VercelLogo,
    hint: "Vercel project id for this app. Must be set per repo — not at team level.",
    placeholder: "prj_...",
    multiline: false,
    repoOnly: true,
  },
  {
    id: "agent37",
    label: "Agent37",
    primaryKey: "AGENT37_API_KEY",
    matchKeys: ["AGENT37_API_KEY"],
    Logo: ServerLogo,
    hint: "Agent37 API key. Lets an app run its sandboxes on Agent37.",
    placeholder: "...",
    multiline: false,
    sandboxExclude: true,
  },
  {
    id: "boat",
    label: "boat",
    primaryKey: "BOAT_API_KEY",
    matchKeys: ["BOAT_API_KEY"],
    Logo: ServerLogo,
    hint: "boat API key. Lets an app run its sandboxes on boat.",
    placeholder: "boat_...",
    multiline: false,
    sandboxExclude: true,
  },
];
