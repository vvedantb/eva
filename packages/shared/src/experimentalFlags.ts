import type { api } from "@eva/backend";
import type { FunctionArgs } from "convex/server";

export type ExperimentalFlagKey = FunctionArgs<typeof api.auth.setExperimentalFlag>["key"];

export type ExperimentalFlagRow = { key: ExperimentalFlagKey; title: string; description: string };

export type ExperimentalFlagGroup = { title: string; flags: ExperimentalFlagRow[] };

/** The Settings → Experimental list, web and phone: each flag's title and description, in groups. */
export const EXPERIMENTAL_FLAG_GROUPS: ExperimentalFlagGroup[] = [
  {
    title: "Appearance",
    flags: [
      {
        key: "disablePageMotion",
        title: "Disable page animations",
        description: "Make every animation and transition instant. Spinners, pulses and shimmers stay on.",
      },
      {
        key: "viewVercelDeployment",
        title: "View Vercel Deployment",
        description:
          "Show the Vercel deployment status in quick task properties, and the View Preview item in the More menu.",
      },
    ],
  },
];

/** The Experimental page's intro, web and phone. */
export const EXPERIMENTAL_FLAGS_INTRO = "Optional features. Off by default until you turn them on.";

/** The groups and flags whose title or description holds `search` (case-insensitive); empty groups drop out. */
export function searchExperimentalFlags(search: string): ExperimentalFlagGroup[] {
  const needle = search.trim().toLowerCase();
  return EXPERIMENTAL_FLAG_GROUPS.map((group) => ({
    title: group.title,
    flags: group.flags.filter(
      (flag) => flag.title.toLowerCase().includes(needle) || flag.description.toLowerCase().includes(needle),
    ),
  })).filter((group) => group.flags.length > 0);
}
