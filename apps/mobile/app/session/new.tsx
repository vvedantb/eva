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
import { IconCalendarClock, IconDots, IconStack2 } from "@vvedantb/native-ui/icons";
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
import { OptionPill, OptionPillFrame, PriorityChip, ProjectChip, TagsChip } from "@/quickTasks/OptionChips";
import { ComputerChip } from "@/computers/ComputerChip";
import { ComputerControlNote } from "@/computers/ComputerControlNote";
import { useControlledComputer } from "@eva/shared/computerApps";
import {
  choiceOfPlace,
  COMPUTER_CLOCK_MS,
  IN_CLOUD,
  livePlace,
  placeOfChoice,
  runPlaceArgs,
  type RunPlace,
} from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { ScheduleSheet } from "@/ui/ScheduleSheet";
import { useRepoTags } from "@eva/shared/pointInTimeQuery";
import { newWorkButtons, newWorkMoreChips, type NewWorkSubmit } from "@eva/shared/newWork";
import dayjs from "@eva/shared/dates";
import { taskCompletionContext, useInlineSuggestion } from "@eva/shared/inlineSuggestion";
import { rememberRepo, RepoPickerTrigger, useLastRepoId } from "@/ui/RepoPicker";
import { CodebasesSheet, LinkedCodebaseChips, useCodebases } from "@/sessions/CodebasesSheet";
import { useScheme } from "@/ui/theme";
import { EvaAurora } from "@/ui/EvaAurora";
import { MentionMenu } from "@/chat/MentionMenu";
import { PastedSecretsSheet } from "@/chat/PastedSecretsSheet";
import { useMentionComposer } from "@/chat/useMentionComposer";
import { FieldCompletion } from "@/chat/ComposerSuggestions";
import { useCompletionHint } from "@/chat/useCompletionHint";
import { useNewWorkAccount } from "@/chat/useNewWorkAccount";
import { chatHref } from "@/ui/screenTabs";

type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];

export default function NewWorkScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ repoId?: string; draftId?: string; stackOn?: string; stackBase?: string }>();
  const leave = () => goBackOrReplace(router, "/sessions");
  const repos = useQuery(api.githubRepos.listWithComputers, {});
  const apps = repos?.filter(({ computerId }) => computerId === undefined);
  const lastRepoId = useLastRepoId();
  const first =
    repos?.find((candidate) => candidate._id === params.repoId) ??
    apps?.find((candidate) => candidate._id === lastRepoId) ??
    apps?.[0] ??
    repos?.[0];
  const linkedDrafts = useQuery(api.sessions.listDrafts, params.draftId && first ? { repoId: first._id } : "skip");
  const initialDraft = linkedDrafts?.find((draft) => draft._id === params.draftId);
  const stackOn = Number(params.stackOn);
  const stack =
    first !== undefined && first._id === params.repoId && params.stackBase !== undefined && Number.isInteger(stackOn) && stackOn > 0
      ? { prNumber: stackOn, headRef: params.stackBase }
      : null;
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
  return <NewWorkForm repos={repos} initialRepo={first} initialDraft={initialDraft} stack={stack} onLeave={leave} />;
}

function NewWorkForm({
  repos,
  initialRepo,
  initialDraft,
  stack,
  onLeave: leave,
}: {
  repos: Repo[];
  initialRepo: Repo;
  initialDraft: QuickTaskDraft | undefined;
  stack: { prNumber: number; headRef: string } | null;
  onLeave: () => void;
}) {
  const router = useRouter();
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const insets = useSafeAreaInsets();
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  const [picked, setPicked] = useState<Id<"githubRepos">>(initialRepo._id);
  const repo = repos.find((candidate) => candidate._id === picked) ?? initialRepo;
  const repoArgs = { repoId: repo._id };
  const repoTags = useRepoTags(repoArgs);
  const projects = useQuery(api.projects.list, repoArgs);
  const submitNewWork = useMutation(api.sessions.submitNewWork);
  const saveDraft = useMutation(api.sessions.saveDraft);
  const apps = repos.filter(({ computerId }) => computerId === undefined);
  const codebases = useCodebases(apps);
  const [pickingRepo, setPickingRepo] = useState(false);
  const drafts = useQuery(api.sessions.listDrafts, repoArgs);
  const navigation = useNavigation();

  const [priority, setPriority] = useState<Priority | undefined>(initialDraft?.priority);
  const [scheduledAt, setScheduledAt] = useState<number | null>(null);
  const [pickedPlace, setPlace] = useState<RunPlace | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [tags, setTags] = useState<string[]>(initialDraft?.tags ?? []);
  const attachments = useAttachments();
  const [projectId, setProjectId] = useState<Id<"projects"> | undefined>(initialDraft?.projectId);
  const [pickedModel, setPickedModel] = useState<AIModel | null>(null);
  const [pickedTraits, setPickedTraits] = useState<StoredModelTraits>({});
  const seededBranch = initialDraft?.baseBranch ?? stack?.headRef;
  const [pickedBranch, setPickedBranch] = useState<{ repoId: Id<"githubRepos">; branch: string } | null>(
    seededBranch ? { repoId: initialRepo._id, branch: seededBranch } : null,
  );
  const [saving, setSaving] = useState<NewWorkSubmit["kind"] | null>(null);
  const [activeDraft, setActiveDraft] = useState<QuickTaskDraft | null>(initialDraft ?? null);
  const activeDraftId = activeDraft?._id ?? null;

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
  const controlsComputer = repo.computerId !== undefined;
  const controlled = useControlledComputer(repo);
  const canUseComputer = !controlsComputer && projectId === undefined && scheduledAt === null;
  const computers = useQuery(api.computers.list, {});
  const defaultChoice = useQuery(api.computers.defaultChoice, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const knownPlace = canUseComputer ? livePlace(pickedPlace, computers, defaultChoice, now) : IN_CLOUD;
  const place = knownPlace ?? IN_CLOUD;
  const onComputer = controlsComputer || place.kind !== "cloud";
  const stackOnPrNumber =
    stack !== null && repo._id === initialRepo._id && baseBranch === stack.headRef ? stack.prNumber : null;
  const buttons = newWorkButtons({
    scheduledAt: controlsComputer ? null : scheduledAt,
    stacksOnPr: stackOnPrNumber !== null,
    onComputer,
  });
  const [moreExpanded, setMoreExpanded] = useState(false);
  const moreChips = newWorkMoreChips({
    expanded: moreExpanded,
    onComputer,
    set: {
      priority: priority !== undefined,
      tags: tags.length > 0,
      project: projectId !== undefined,
      schedule: scheduledAt !== null,
    },
  });

  const fileIds = [...(activeDraft?.attachmentStorageIds ?? []), ...attachments.storageIds];
  const attachmentStorageIds = fileIds.length > 0 ? fileIds : undefined;
  const draftToSave =
    saving === null && prompt.trim()
      ? {
          id: activeDraftId ?? undefined,
          repoId: repo._id,
          description,
          baseBranch: branchLocked ? undefined : baseBranch,
          projectId,
          attachmentStorageIds,
        }
      : null;
  useEffect(() => {
    const unsubscribe = navigation.addListener("removed", () => {
      if (draftToSave) saveDraft(draftToSave).catch(() => toast.error("Couldn't save draft"));
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, draftToSave, saveDraft]);

  const allTags = [...new Set([...TASK_TAGS, ...(repoTags ?? [])])].sort();
  const canSubmit =
    saving === null &&
    prompt.trim().length > 0 &&
    displayBranch.length > 0 &&
    knownPlace !== null &&
    (!controlsComputer || controlled?.blocked === null);

  const changeRepo = (repoId: Id<"githubRepos">) => {
    setPicked(repoId);
    if (apps.some((app) => app._id === repoId)) rememberRepo(repoId);
    setProjectId(undefined);
    setActiveDraft(null);
    codebases.clear();
  };

  const loadDraft = (draft: QuickTaskDraft) => {
    composer.load(draftPrompt(draft));
    setPickedBranch(draft.baseBranch ? { repoId: repo._id, branch: draft.baseBranch } : null);
    setActiveDraft(draft);
    setProjectId(draft.projectId);
    setTags(draft.tags ?? []);
    setPriority(draft.priority);
  };
  const resetForm = () => {
    composer.load("");
    setPriority(undefined);
    setTags([]);
    setProjectId(undefined);
    setPickedModel(null);
    setPickedTraits({});
    account.reset();
    setPickedBranch(null);
    setActiveDraft(null);
    setScheduledAt(null);
    setPlace(null);
    setMoreExpanded(false);
    attachments.clear();
  };

  const submit = async (choice: NewWorkSubmit) => {
    if (!canSubmit) return;
    if (attachments.uploading) {
      toast.error("Wait for the attachments to upload");
      return;
    }
    setSaving(choice.kind);
    try {
      const { session } = await submitNewWork({
        repoId: repo._id,
        draftId: activeDraftId ?? undefined,
        prompt: description,
        baseBranch: branchLocked ? undefined : baseBranch,
        model,
        providerAccountId: account.account.value,
        reasoningLevel: traits.effortLevel,
        thinkingEnabled: traits.thinkingEnabled,
        use1mContext: traits.use1mContext,
        fastMode: traits.fastMode,
        projectId,
        priority,
        tags: tags.length > 0 ? tags : undefined,
        attachmentStorageIds,
        ...codebases.startArgs(),
        ...(stackOnPrNumber === null ? {} : { stackOnPrNumber }),
        ...runPlaceArgs(place),
        submit: choice,
      });
      if (session) router.replace(chatHref(session.id));
      else leave();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : choice.kind === "run" ? "Couldn't start" : "Couldn't create task");
      setSaving(null);
    }
  };

  return (
    <Screen onBack={leave}>
      <KeyboardAvoidingView style={{ flex: 1 }}>
        <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 4, paddingHorizontal: 16, paddingBottom: 16 }}>
          <RepoPickerTrigger repo={repo} expanded={pickingRepo} onPress={() => setPickingRepo(true)} />
          <CodebasesSheet
            open={pickingRepo}
            onOpenChange={setPickingRepo}
            repos={apps}
            primary={repo}
            codebases={codebases}
            onPickPrimary={changeRepo}
          />
          <LinkedCodebaseChips codebases={codebases} />
          {composer.menu ? <MentionMenu menu={composer.menu} onPick={composer.pick} onDismiss={composer.dismiss} /> : null}
          <TextInput
            value={prompt}
            onChangeText={composer.setText}
            placeholder="Describe the work…"
            placeholderTextColor={theme.mutedForeground}
            accessibilityLabel="Describe the work"
            autoFocus
            multiline
            textAlignVertical="top"
            className="font-instrument-sans min-h-24 py-2 text-base"
            style={{ color: theme.foreground }}
          />
          <PastedSecretsSheet held={composer.heldSecrets} />
          <FieldCompletion completion={completion.suggestion} onUse={(rest) => composer.setText(`${composer.text}${rest}`)} />
          {attachments.items.length > 0 ? (
            <Attachments>
              {attachments.items.map((item) => (
                <Attachment key={item.id} data={item} onRemove={() => attachments.remove(item.id)} />
              ))}
            </Attachments>
          ) : null}
          {controlled ? <ComputerControlNote computer={controlled} /> : null}
          <View className="flex-row flex-wrap items-center gap-1.5 pt-2">
            <AttachButton attachments={attachments} />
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
            {controlsComputer ? null : (
              <OptionPillFrame>
                <BaseBranchChip
                  repoId={repo._id}
                  value={displayBranch}
                  onChange={(branch) => setPickedBranch({ repoId: repo._id, branch })}
                  disabled={branchLocked}
                />
              </OptionPillFrame>
            )}
            {canUseComputer ? (
              <ComputerChip
                value={choiceOfPlace(place)}
                onChange={(choice) => setPlace(placeOfChoice(choice))}
              />
            ) : null}
            {moreChips.shown.priority ? <PriorityChip value={priority} onChange={setPriority} /> : null}
            {moreChips.shown.tags ? <TagsChip allTags={allTags} value={tags} onChange={setTags} /> : null}
            {moreChips.shown.project ? <ProjectChip projects={projects} value={projectId} onChange={setProjectId} /> : null}
            {moreChips.shown.schedule ? (
              <OptionPill
                icon={<IconCalendarClock size={14} color={scheduledAt === null ? theme.mutedForeground : theme.foreground} />}
                label={scheduledAt === null ? "Schedule" : dayjs(scheduledAt).format("MMM D, h:mm A")}
                set={scheduledAt !== null}
                accessibilityLabel={scheduledAt === null ? "Schedule the run" : "Change the scheduled run"}
                onPress={() => setScheduleOpen(true)}
              />
            ) : null}
            {moreChips.showMore ? (
              <OptionPill
                icon={<IconDots size={14} color={theme.mutedForeground} />}
                label="More"
                set={false}
                accessibilityLabel="More options: priority, tags, project, schedule"
                onPress={() => setMoreExpanded(true)}
              />
            ) : null}
            {stackOnPrNumber === null ? null : (
              <OptionPill
                icon={<IconStack2 size={14} color={theme.foreground} />}
                label={`Stacks on #${stackOnPrNumber}`}
                set
                accessibilityLabel={`Stacks on pull request ${stackOnPrNumber}`}
                disabled
                onPress={() => {}}
              />
            )}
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
            onDelete={(draftId) => {
              if (draftId === activeDraftId) resetForm();
            }}
          />
          {buttons.save === null ? null : (
            <View className="min-w-0 flex-1">
              <Button
                variant="secondary"
                onPress={() => {
                  if (buttons.save) void submit(buttons.save.submit);
                }}
                disabled={!canSubmit}
                loading={saving === "save"}
              >
                {buttons.save.label}
              </Button>
            </View>
          )}
          <View className="min-w-0 flex-1">
            <Button
              onPress={() => void submit(buttons.primary.submit)}
              disabled={!canSubmit}
              loading={saving === buttons.primary.submit.kind}
            >
              {buttons.primary.label}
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
      <EvaAurora />
      <StackPageHeader title="New" onBack={onBack} />
      {children}
    </View>
  );
}
