import type { Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type {
  experimentalFlagKeyValidator,
  resolvedExperimentalFlagsValidator,
} from "../_validators/shapes";

export type ExperimentalFlagKey = Infer<typeof experimentalFlagKeyValidator>;

export type ResolvedExperimentalFlags = Infer<
  typeof resolvedExperimentalFlagsValidator
>;

/** Resolves experimental flags for a user. Missing / unset keys are false. */
export function resolveExperimentalFlags(
  user: Doc<"users"> | null | undefined,
): ResolvedExperimentalFlags {
  const flags = user?.experimentalFlags;
  return {
    sessionTabs: flags?.sessionTabs ?? false,
    blurPid: flags?.blurPid ?? false,
    voiceDictation: flags?.voiceDictation ?? false,
    composerAutocomplete: flags?.composerAutocomplete ?? false,
    composerPredictions: flags?.composerPredictions ?? false,
    simpleViewSandboxControls: flags?.simpleViewSandboxControls ?? false,
    simpleViewSandboxTabs: flags?.simpleViewSandboxTabs ?? false,
    simpleViewModelPicker: flags?.simpleViewModelPicker ?? false,
    simpleViewUsageDetails: flags?.simpleViewUsageDetails ?? false,
    simpleViewGitDetails: flags?.simpleViewGitDetails ?? false,
    simpleViewChatActivity: flags?.simpleViewChatActivity ?? false,
    simpleViewBackgroundChips: flags?.simpleViewBackgroundChips ?? false,
    simpleViewNavigation: flags?.simpleViewNavigation ?? false,
    replyChime: flags?.replyChime ?? false,
    notificationBell: flags?.notificationBell ?? false,
    disablePageMotion: flags?.disablePageMotion ?? false,
    viewVercelDeployment: flags?.viewVercelDeployment ?? false,
    disableAutoArchive: flags?.disableAutoArchive ?? false,
    askTeammates: flags?.askTeammates ?? false,
    claudeStyleActivity: flags?.claudeStyleActivity ?? false,
    openPrsOnGithub: flags?.openPrsOnGithub ?? false,
    scopeCheck: flags?.scopeCheck ?? false,
    manualSideBranchPublish: flags?.manualSideBranchPublish ?? false,
    draftReadiness: flags?.draftReadiness ?? false,
    skillSuggestions: flags?.skillSuggestions ?? false,
    workspaceTabs: flags?.workspaceTabs ?? false,
    viewPrsChip: flags?.viewPrsChip ?? false,
    popOutPreview: flags?.popOutPreview ?? false,
    hideChatJumpRail: flags?.hideChatJumpRail ?? false,
  };
}
