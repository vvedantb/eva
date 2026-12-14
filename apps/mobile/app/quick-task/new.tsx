import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  api,
  getAIModelProvider,
  normalizeAIModel,
  storedTraitsFromRepoDefaults,
  type AIModel,
  type Id,
  type StoredModelTraits,
} from "@eva/backend";
import { draftPrompt, TASK_TAGS, type Priority } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCalendarClock } from "@tabler/icons-react-native";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared/gitDefaults";
import { Attachment, Attachments } from "@vvedantb/native-ui/ai";
import { goBackOrReplace } from "@vvedantb/native-ui/expo-router";
import { StackPageHeader } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, EmptyState, KeyboardAvoidingView } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FunctionReturnType } from "convex/server";
import { AttachButton } from "@/chat/AttachButton";
import { BaseBranchChip } from "@/chat/BranchChips";
import { useAttachments } from "@/chat/useAttachments";
import { ModelChip } from "@/chat/ModelChip";
import { DraftsMenu, type QuickTaskDraft } from "@/quickTasks/DraftsMenu";
import { OptionPill, OptionPillFrame, PriorityChip, ProjectChip, ReviewerChip, TagsChip } from "@/quickTasks/OptionChips";
import { ScheduleSheet } from "@/ui/ScheduleSheet";
import { newTaskSubmitLabels } from "@eva/shared/newWork";
import dayjs from "@eva/shared/dates";
import { taskCompletionContext, useInlineSuggestion } from "@eva/shared/inlineSuggestion";
import { rememberRepo, RepoPicker, useLastRepoId } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";
import { MentionMenu } from "@/chat/MentionMenu";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { FieldCompletion } from "@/chat/ComposerSuggestions";
import { useCompletionHint } from "@/chat/useCompletionHint";
import { useNewWorkAccount } from "@/chat/useNewWorkAccount";

type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];

/**
 * A new quick task, as the web `QuickTaskModal` on a phone: a full screen in
 * place of the dialog. The repo (the web takes it from the page), one prompt
 * ("Describe the task…"; the server titles the task from it), then the web
 * option chips, each opening a bottom sheet: priority, code reviewer, model
 * and traits with its provider account (own, teammates' shared, or Team, as
 * the web `useProviderAccounts`), base branch (locked to the project's when a project is
 * picked), tags and project. "Save" and "Save and Run" sit at the bottom in
 * thumb reach and call the web's `agentTasks.createQuickTask`: "Save" files
 * the task in To Do (a project task goes to the project's coordinator), "Save and Run" (`run`)
 * starts it (a project task is approved, so the project's scheduler runs
 * it). The screen then goes back to the list, as the dialog closes (to Quick
 * Tasks after a deep link). Files attach with the chat's picker
 * (`AttachButton`).
 *
 * Drafts are the web's: leaving with a prompt saves one
 * (`agentTasks.saveDraft`, as the dialog's close), and "Drafts (N)" beside
 * the buttons lists the repo's saved drafts, from any device, to load or
 * delete. Either button on a loaded draft promotes it
 * (`agentTasks.activateDraft`). A link with `draftId` (a Drafts card) opens
 * with that draft loaded, as the web Drafts page opens the dialog with
 * `?draft=`.
 *
 * Not here from the web dialog: voice input, @ mentions and /
 * skills, the readiness check, "New project..." and the keyboard
 * shortcut (Return is a newline, as the phone's session composer).
 */
export default function NewQuickTaskScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ repoId?: string; draftId?: string }>();
  const leave = () => goBackOrReplace(router, "/sessions?section=quick-tasks");
  const repos = useQuery(api.githubRepos.list, {});
  const lastRepoId = useLastRepoId();
  const first =
    repos?.find((candidate) => candidate._id === params.repoId) ?? repos?.find((candidate) => candidate._id === lastRepoId) ?? repos?.[0];
  const linkedDrafts = useQuery(api.agentTasks.listDrafts, params.draftId && first ? { repoId: first._id } : "skip");
  const initialDraft = linkedDrafts?.find((draft) => draft._id === params.draftId);
  if (repos === undefined || (params.draftId && first && linkedDrafts === undefined)) {
    return <Screen onBack={leave}><CenteredSpinner label="Loading repos" /></Screen>;
  }
  if (!first) {
    return (
      <Screen onBack={leave}>
        <EmptyState title="No repos" description="Connect a repo on the web. It shows up here." />
      </Screen>
    );
  }
  return <NewQuickTaskForm repos={repos} initialRepo={first} initialDraft={initialDraft} onLeave={leave} />;
}

function NewQuickTaskForm({
  repos,
  initialRepo,
  initialDraft,
  onLeave: leave,
}: {
  repos: Repo[];
  initialRepo: Repo;
  initialDraft: QuickTaskDraft | undefined;
  onLeave: () => void;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const insets = useSafeAreaInsets();
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  const [picked, setPicked] = useState<Id<"githubRepos">>(initialRepo._id);
  const repo = repos.find((candidate) => candidate._id === picked) ?? initialRepo;
  const repoArgs = { repoId: repo._id };
  const tasks = useQuery(api.agentTasks.getAllTasks, repoArgs);
  const projects = useQuery(api.projects.list, repoArgs);
  const users = useQuery(api.users.listAll, {});
  const createQuickTask = useMutation(api.agentTasks.createQuickTask);
  const saveDraft = useMutation(api.agentTasks.saveDraft);
  const activateDraft = useMutation(api.agentTasks.activateDraft);
  const scheduleExecution = useMutation(api.agentTasks.scheduleExecution);
  const drafts = useQuery(api.agentTasks.listDrafts, repoArgs);
  const navigation = useNavigation();

  const [priority, setPriority] = useState<Priority | undefined>(undefined);
  const [scheduledAt, setScheduledAt] = useState<number | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const submitLabels = newTaskSubmitLabels(scheduledAt);
  const [assignedTo, setAssignedTo] = useState<Id<"users"> | undefined>(undefined);
  const [tags, setTags] = useState<string[]>(initialDraft?.tags ?? []);
  const attachments = useAttachments();
  const [projectId, setProjectId] = useState<Id<"projects"> | undefined>(initialDraft?.projectId);
  const [pickedModel, setPickedModel] = useState<AIModel | null>(null);
  const [pickedTraits, setPickedTraits] = useState<StoredModelTraits>({});
  const [pickedBranch, setPickedBranch] = useState<{ repoId: Id<"githubRepos">; branch: string } | null>(
    initialDraft?.baseBranch ? { repoId: initialRepo._id, branch: initialDraft.baseBranch } : null,
  );
  const [saving, setSaving] = useState<"save" | "run" | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<Id<"agentTasks"> | null>(initialDraft?._id ?? null);

  const project = useQuery(api.projects.get, projectId ? { id: projectId } : "skip");
  const model = pickedModel ?? normalizeAIModel(repo.defaultModel);
  const account = useNewWorkAccount(model);
  const composer = useMentionComposer(repo._id, getAIModelProvider(model), undefined, [], initialDraft ? draftPrompt(initialDraft) : "");
  const prompt = composer.text;
  const completion = useInlineSuggestion(composer.text, useCompletionHint(taskCompletionContext(repo)));
  const description = composer.tokenize(prompt).trim();
  const traits: StoredModelTraits = { ...storedTraitsFromRepoDefaults(repo), ...pickedTraits };
  const repoBranch = repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;
  const baseBranch = pickedBranch?.repoId === repo._id ? pickedBranch.branch : repoBranch;
  const branchLocked = projectId !== undefined;
  const displayBranch = branchLocked ? (project?.baseBranch ?? repoBranch) : baseBranch;

  const draftToSave =
    saving === null && prompt.trim()
      ? {
          id: activeDraftId ?? undefined,
          repoId: repo._id,
          description,
          baseBranch: branchLocked ? undefined : baseBranch,
          projectId,
        }
      : null;
  useEffect(() => {
    const unsubscribe = navigation.addListener("removed", () => {
      if (draftToSave) saveDraft(draftToSave).catch(() => toast.error("Couldn't save draft"));
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, draftToSave, saveDraft]);

  const allTags = [...new Set([...TASK_TAGS, ...(tasks ?? []).flatMap((task) => task.tags ?? [])])].sort();
  const canSubmit = saving === null && prompt.trim().length > 0 && displayBranch.length > 0;

  const changeRepo = (repoId: Id<"githubRepos">) => {
    setPicked(repoId);
    rememberRepo(repoId);
    setProjectId(undefined);
    setActiveDraftId(null);
  };

  const loadDraft = (draft: QuickTaskDraft) => {
    composer.load(draftPrompt(draft));
    setPickedBranch(draft.baseBranch ? { repoId: repo._id, branch: draft.baseBranch } : null);
    setActiveDraftId(draft._id);
    setProjectId(draft.projectId);
    setTags(draft.tags ?? []);
  };
  const resetForm = () => {
    composer.load("");
    setPriority(undefined);
    setAssignedTo(undefined);
    setTags([]);
    setProjectId(undefined);
    setPickedModel(null);
    setPickedTraits({});
    account.reset();
    setPickedBranch(null);
    setActiveDraftId(null);
    setScheduledAt(null);
    attachments.clear();
  };

  const submit = async (run: boolean) => {
    if (!canSubmit) return;
    if (attachments.uploading) {
      toast.error("Wait for the attachments to upload");
      return;
    }
    setSaving(run ? "run" : "save");
    const fields = {
      description,
      baseBranch: branchLocked ? undefined : baseBranch,
      model,
      providerAccountId: account.account.value,
      reasoningLevel: traits.effortLevel,
      thinkingEnabled: traits.thinkingEnabled,
      use1mContext: traits.use1mContext,
      fastMode: traits.fastMode,
      tags: tags.length > 0 ? tags : undefined,
      assignedTo,
      attachmentStorageIds: attachments.storageIds.length > 0 ? attachments.storageIds : undefined,
      run,
    };
    try {
      let taskId = activeDraftId;
      if (activeDraftId) await activateDraft({ id: activeDraftId, ...fields });
      else taskId = await createQuickTask({ repoId: repo._id, ...fields, projectId, priority });
      if (taskId && scheduledAt !== null && !run) await scheduleExecution({ id: taskId, scheduledAt });
      leave();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create task");
      setSaving(null);
    }
  };

  return (
    <Screen onBack={leave}>
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 4, paddingHorizontal: 16, paddingBottom: 16 }}>
          <RepoPicker repos={repos} value={repo} onChange={changeRepo} />
          {composer.menu ? <MentionMenu menu={composer.menu} onPick={composer.pick} onDismiss={composer.dismiss} /> : null}
          <TextInput
            value={prompt}
            onChangeText={composer.setText}
            placeholder="Describe the task…"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Describe the task"
            autoFocus
            multiline
            textAlignVertical="top"
            className="font-instrument-sans min-h-40 py-2 text-base"
            style={{ color: theme.foreground }}
          />
          <FieldCompletion completion={completion.suggestion} onUse={(rest) => composer.setText(`${composer.text}${rest}`)} />
          {attachments.items.length > 0 ? (
            <Attachments>
              {attachments.items.map((item) => (
                <Attachment key={item.id} data={item} onRemove={() => attachments.remove(item.id)} />
              ))}
            </Attachments>
          ) : null}
          <View className="flex-row flex-wrap items-center gap-1.5 pt-2">
            <AttachButton attachments={attachments} />
            <PriorityChip value={priority} onChange={setPriority} />
            <ReviewerChip users={users} value={assignedTo} onChange={setAssignedTo} />
            {simpleModelPicker ? null : (
              <OptionPillFrame>
                <ModelChip
                  repoId={repo._id}
                  model={model}
                  traits={traits}
                  onModelChange={(next) => {
                    setPickedModel(next);
                    account.onModelChange(next);
                  }}
                  account={account.account}
                  onTraitsChange={(partial) => setPickedTraits((current) => ({ ...current, ...partial }))}
                />
              </OptionPillFrame>
            )}
            <OptionPillFrame>
              <BaseBranchChip
                repoId={repo._id}
                value={displayBranch}
                onChange={(branch) => setPickedBranch({ repoId: repo._id, branch })}
                disabled={branchLocked}
              />
            </OptionPillFrame>
            <TagsChip allTags={allTags} value={tags} onChange={setTags} />
            <ProjectChip projects={projects} value={projectId} onChange={setProjectId} />
            <OptionPill
              icon={<IconCalendarClock size={14} color={scheduledAt === null ? theme.mutedForeground : theme.foreground} />}
              label={scheduledAt === null ? "Schedule" : dayjs(scheduledAt).format("MMM D, h:mm A")}
              set={scheduledAt !== null}
              accessibilityLabel={scheduledAt === null ? "Schedule the run" : "Change the scheduled run"}
              onPress={() => setScheduleOpen(true)}
            />
          </View>
          <ScheduleSheet
            open={scheduleOpen}
            onOpenChange={setScheduleOpen}
            title="Schedule the run"
            scheduledAt={scheduledAt ?? undefined}
            onSchedule={setScheduledAt}
            onRemove={scheduledAt === null ? undefined : () => setScheduledAt(null)}
          />
        </ScrollView>
        <View className="flex-row items-center gap-2 px-4 pt-2" style={{ paddingBottom: insets.bottom + 12 }}>
          <DraftsMenu
            drafts={drafts}
            onLoad={loadDraft}
            onDeleted={(draftId) => {
              if (draftId === activeDraftId) resetForm();
            }}
          />
          {submitLabels.showRun ? (
            <View className="min-w-0 flex-1">
              <Button variant="secondary" onPress={() => void submit(true)} disabled={!canSubmit} loading={saving === "run"}>
                Save and Run
              </Button>
            </View>
          ) : null}
          <View className="min-w-0 flex-1">
            <Button onPress={() => void submit(false)} disabled={!canSubmit} loading={saving === "save"}>
              {submitLabels.save}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Screen({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <View className="flex-1">
      <StackPageHeader title="New Quick Task" onBack={onBack} />
      {children}
    </View>
  );
}
