import { api } from "@eva/backend";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { isSimpleViewPartOn, SIMPLE_VIEW_PART_ROWS, simpleViewFlagsPatch, type SimpleViewPart } from "./simpleView";

export type ExperimentalFlagKey = FunctionArgs<typeof api.auth.setExperimentalFlag>["key"];

export type ExperimentalFlagRow = { key: ExperimentalFlagKey; title: string; description: string };

/** A master row: one switch over its parts, which show nested under it with a title only. */
export type ExperimentalMasterRow = {
  master: "simpleView";
  title: string;
  description: string;
  parts: readonly { key: ExperimentalFlagKey; title: string }[];
};

export type ExperimentalGroupRow = ExperimentalFlagRow | ExperimentalMasterRow;

export type ExperimentalFlagGroup = { title: string; flags: readonly ExperimentalGroupRow[] };

type RowKeys<R> = R extends { key: infer K }
  ? K
  : R extends { parts: readonly (infer P)[] }
    ? P extends { key: infer K }
      ? K
      : never
    : never;

type UnlistedKey<T extends readonly ExperimentalFlagGroup[]> = Exclude<
  ExperimentalFlagKey,
  RowKeys<T[number]["flags"][number]>
>;

function listEveryFlag<const T extends readonly ExperimentalFlagGroup[]>(
  groups: T & ([UnlistedKey<T>] extends [never] ? unknown : { unlistedFlags: UnlistedKey<T> }),
): ExperimentalFlagGroup[] {
  return [...groups];
}

/** The Settings → Experimental list, web and phone: each flag's title and description, in groups. */
export const EXPERIMENTAL_FLAG_GROUPS = listEveryFlag([
  {
    title: "Appearance",
    flags: [
      {
        key: "disablePageMotion",
        title: "Disable page animations",
        description: "Make every animation and transition instant. Spinners, pulses and shimmers stay on.",
      },
      {
        key: "sessionTabs",
        title: "Chrome-style session tabs",
        description: "Use horizontal tabs grouped by app. Archived and merged PRs move into an Archived menu.",
      },
      {
        key: "blurPid",
        title: "Blur personal info",
        description: "Blur names and emails when screen recording. Avatars stay visible.",
      },
      {
        key: "claudeStyleActivity",
        title: "Claude-style activity steps",
        description:
          "Keep a reply's activity steps open in chat after the agent finishes, instead of folding them under Worked for. Text the agent writes between tool runs shows in order, between the steps (new turns only).",
      },
      {
        key: "workspaceTabs",
        title: "Editor, Computer and Files tabs",
        description: "Show the code editor, the sandbox desktop and the file viewer in the sandbox panel.",
      },
      {
        key: "popOutPreview",
        title: "Pop out preview",
        description: "Show a button in the preview toolbar that floats the preview in a mini player.",
      },
      {
        key: "hideChatJumpRail",
        title: "Hide message jump rail",
        description: "Remove the message ticks at the side of every chat on the web.",
      },
      {
        master: "simpleView",
        title: "Simple view",
        description: "Hide developer tools and details.",
        parts: SIMPLE_VIEW_PART_ROWS,
      },
    ],
  },
  {
    title: "Composer",
    flags: [
      {
        key: "voiceDictation",
        title: "Voice dictation",
        description: "Use speech-to-text in chat and quick tasks. Requires microphone permission.",
      },
      {
        key: "composerAutocomplete",
        title: "Composer autocomplete",
        description: "Suggest inline completions while typing in chat and task composers. Press Tab to accept.",
      },
      {
        key: "composerPredictions",
        title: "Composer predictions",
        description:
          "Suggest your next message when Eva finishes a turn. Press Tab to put it in the composer. It never sends on its own.",
      },
      {
        key: "draftReadiness",
        title: "Draft check",
        description:
          "Check a new chat's first message or a quick task's description while you type. A banner names what is missing, like where the change goes.",
      },
      {
        key: "skillSuggestions",
        title: "Skill suggestions",
        description:
          "Suggest a / skill that fits your message while you type. Chips appear above the composer; tap one to add it.",
      },
      {
        key: "viewPrsChip",
        title: "View PRs chip",
        description: "Show a chip above the composer when the chat has pull requests. Tap it to open one.",
      },
    ],
  },
  {
    title: "Notifications",
    flags: [
      {
        key: "replyChime",
        title: "Reply chime",
        description:
          "Play the notification sound when the agent finishes replying to you. Only your turns chime, and only on this machine.",
      },
      {
        key: "notificationBell",
        title: "Notification bell",
        description:
          "Ring a bell when a new notification arrives. Sounds different from the reply chime, and only plays on this machine.",
      },
    ],
  },
  {
    title: "Agent",
    flags: [
      {
        key: "askTeammates",
        title: "Ask teammates",
        description:
          "Let the agent route design and product questions to teammates through Manager Ave. Also shows your work profile and the waiting-on-teammates banner above the composer.",
      },
      {
        key: "scopeCheck",
        title: "Scope check",
        description:
          "After a reply that changes code, check each change against your request. A chip under the reply flags changes you did not ask for or were not told about (new turns only).",
      },
    ],
  },
  {
    title: "Git and pull requests",
    flags: [
      {
        key: "manualSideBranchPublish",
        title: "Manual side branch pushes",
        description:
          "Eva auto-commits and auto-pushes only the chat's own branch at the end of your turns. Side branches the agent creates are left to the agent, or to Commit & push on the branch chip.",
      },
      {
        key: "disableAutoArchive",
        title: "Disable auto-archive",
        description:
          "Keep sessions you create open when every pull request they hold is merged or closed. You can still archive them yourself.",
      },
      {
        key: "openPrsOnGithub",
        title: "Open pull requests on GitHub",
        description:
          "Open a pull request on GitHub in a new tab when you click it in the Reviews sidebar, instead of the review view in Eva. Cmd or Ctrl-click still opens it in Eva.",
      },
      {
        key: "viewVercelDeployment",
        title: "View Vercel Deployment",
        description:
          "Show the Vercel deployment status in quick task properties, and the View Preview item in the More menu.",
      },
    ],
  },
]);

/** The Experimental page's intro, web and phone. */
export const EXPERIMENTAL_FLAGS_INTRO = "Optional features. Off by default until you turn them on.";

/** The groups and rows whose title or description holds `search` (case-insensitive); a master row also matches on a part's title. Empty groups drop out. */
export function searchExperimentalFlags(search: string): ExperimentalFlagGroup[] {
  const needle = search.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(needle);
  return EXPERIMENTAL_FLAG_GROUPS.map((group) => ({
    title: group.title,
    flags: group.flags.filter(
      (row) =>
        matches(row.title) ||
        matches(row.description) ||
        ("parts" in row && row.parts.some((part) => matches(part.title))),
    ),
  })).filter((group) => group.flags.length > 0);
}

/** Whether one part of Simple view is on for the signed-in user (off while the flags load). Web and phone read Simple view only through this. */
export function useSimpleViewPart(part: SimpleViewPart): boolean {
  return isSimpleViewPartOn(useQuery(api.auth.getExperimentalFlags, {}), part);
}

/**
 * The Experimental page's state, web and phone: the resolved flags, a single
 * flag's setter and the Simple view master's setter (every part at once). Both
 * write the cached flags at once, so the switches move before the server answers.
 */
export function useExperimentalFlagSettings() {
  const flags = useQuery(api.auth.getExperimentalFlags, {});
  const setFlag = useMutation(api.auth.setExperimentalFlag).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getExperimentalFlags, {});
    if (current) store.setQuery(api.auth.getExperimentalFlags, {}, { ...current, [args.key]: args.enabled });
  });
  const setSimpleView = useMutation(api.auth.setSimpleView).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getExperimentalFlags, {});
    if (current) store.setQuery(api.auth.getExperimentalFlags, {}, { ...current, ...simpleViewFlagsPatch(args.enabled) });
  });
  return { flags, setFlag, setSimpleView };
}
