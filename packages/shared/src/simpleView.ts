export const SIMPLE_VIEW_PART_KEY = {
  sandboxControls: "simpleViewSandboxControls",
  sandboxTabs: "simpleViewSandboxTabs",
  modelPicker: "simpleViewModelPicker",
  usageDetails: "simpleViewUsageDetails",
  gitDetails: "simpleViewGitDetails",
  chatActivity: "simpleViewChatActivity",
  backgroundChips: "simpleViewBackgroundChips",
  navigation: "simpleViewNavigation",
} as const;

export type SimpleViewPart = keyof typeof SIMPLE_VIEW_PART_KEY;

export type SimpleViewFlagKey = (typeof SIMPLE_VIEW_PART_KEY)[SimpleViewPart];

export type SimpleViewFlags = Readonly<Record<SimpleViewFlagKey, boolean>>;

export const SIMPLE_VIEW_PART_ROWS = [
  { key: SIMPLE_VIEW_PART_KEY.sandboxControls, title: "Hide sandbox controls" },
  { key: SIMPLE_VIEW_PART_KEY.sandboxTabs, title: "Fewer sandbox tabs" },
  { key: SIMPLE_VIEW_PART_KEY.modelPicker, title: "Simple model picker" },
  { key: SIMPLE_VIEW_PART_KEY.usageDetails, title: "Hide usage and context" },
  { key: SIMPLE_VIEW_PART_KEY.gitDetails, title: "Hide PR and git details" },
  { key: SIMPLE_VIEW_PART_KEY.chatActivity, title: "Simpler chat activity" },
  { key: SIMPLE_VIEW_PART_KEY.backgroundChips, title: "Hide background chips" },
  { key: SIMPLE_VIEW_PART_KEY.navigation, title: "Simpler navigation" },
] as const;

export function isSimpleViewPartOn(flags: SimpleViewFlags | undefined, part: SimpleViewPart): boolean {
  return flags?.[SIMPLE_VIEW_PART_KEY[part]] === true;
}

export type SimpleViewState = "on" | "off" | "mixed";

export function simpleViewState(flags: SimpleViewFlags): SimpleViewState {
  const on = SIMPLE_VIEW_PART_ROWS.filter((row) => flags[row.key]).length;
  if (on === 0) return "off";
  return on === SIMPLE_VIEW_PART_ROWS.length ? "on" : "mixed";
}

export function simpleViewFlagsPatch(enabled: boolean): Record<SimpleViewFlagKey, boolean> {
  return {
    simpleViewSandboxControls: enabled,
    simpleViewSandboxTabs: enabled,
    simpleViewModelPicker: enabled,
    simpleViewUsageDetails: enabled,
    simpleViewGitDetails: enabled,
    simpleViewChatActivity: enabled,
    simpleViewBackgroundChips: enabled,
    simpleViewNavigation: enabled,
  };
}
