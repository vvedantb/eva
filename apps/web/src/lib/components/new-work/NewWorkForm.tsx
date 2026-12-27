import { taskCompletionContext } from "@eva/shared/inlineSuggestion";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  Button,
  Spinner,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Badge,
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import {
  api,
  DEFAULT_AI_MODEL,
  normalizeAIModel,
  storedTraitsFromRepoDefaults,
  type AIModel,
  type Id,
  type StoredModelTraits,
} from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import type { FunctionReturnType } from "convex/server";
import { useRepo } from "@/lib/contexts/RepoContext";
import {
  useAvailableAiModels,
  useProviderAccounts,
} from "@/lib/hooks/useAvailableAiModels";
import { useBaseBranchState } from "@/lib/hooks/useBaseBranchState";
import {
  defaultProviderAccountId,
  providerAccountIdForModel,
} from "@/lib/utils/defaultProviderAccount";
import { BranchSelect } from "@/lib/components/BranchSelect";
import { ModelSelectWithTraits } from "@/lib/components/ModelSelectWithTraits";
import {
  IconFileText,
  IconTrash,
  IconGitBranch,
  IconTag,
  IconCheck,
  IconX,
  IconInfoCircle,
  IconMicrophone,
  IconPlayerStop,
  IconStack2,
  IconDots,
} from "@tabler/icons-react";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { useGatewayDictation } from "@/lib/hooks/useGatewayDictation";
import { useTranscriptPolish } from "@/lib/hooks/useTranscriptPolish";
import {
  DescriptionMentionEditor,
  type DescriptionMentionEditorHandle,
} from "@/lib/components/tasks/_components/DescriptionMentionEditor";
import { attachPastedTextIfLarge } from "@/lib/components/attachments/attachmentMeta";
import { tokenizedToEditable } from "@/lib/components/mentions";
import { PriorityPicker } from "@/lib/components/priority/PriorityPicker";
import type { Priority } from "@/lib/components/priority/priorityMeta";
import { NewProjectModal } from "@/lib/components/projects/NewProjectModal";
import { DraftReadinessBanner } from "@/lib/components/draft-readiness/DraftReadinessBanner";
import { useDraftReadiness } from "@/lib/components/draft-readiness/useDraftReadiness";
import { ProjectPicker } from "@/lib/components/quick-tasks/_components/ProjectPicker";
import {
  AttachFilesChip,
  TaskFilesSection,
} from "@/lib/components/quick-tasks/_components/TaskFilesSection";
import { useTaskAttachments } from "@/lib/components/quick-tasks/useTaskAttachments";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "@/lib/components/quick-tasks/_utils/optionBadge";
import { ScheduleChip } from "@/lib/components/quick-tasks/_components/ScheduleChip";
import {
  newWorkButtons,
  newWorkMoreChips,
  type NewWorkSubmit,
} from "@eva/shared/newWork";
import {
  draftCountAfterRemove,
  draftPrompt,
  draftsAfterRemove,
  TASK_TAGS,
  toRunTraitArgs,
} from "@eva/shared";
import { useNavigate } from "@tanstack/react-router";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { CodebasesPicker, useCodebasesSelection } from "./CodebasesPicker";
import { ComputerPicker } from "@/lib/components/computers/ComputerPicker";
import { FolderPicker } from "@/lib/components/computers/FolderPicker";
import { IN_CLOUD, livePlace, runPlaceArgs, type RunPlace, COMPUTER_CLOCK_MS } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { EvaAurora } from "@/lib/components/EvaAurora";
import { catchMutationError } from "@/lib/utils/mutationToast";

type QuickTaskDraft = FunctionReturnType<
  typeof api.sessions.listDrafts
>[number];

function undefinedIfEmpty<T>(items: T[]): T[] | undefined {
  return items.length > 0 ? items : undefined;
}

export type { QuickTaskDraft };

interface NewWorkFormProps {
  onClose: () => void;
  onSwitchRepo: (repoId: Id<"githubRepos">) => void;
  initialDraft?: QuickTaskDraft;
  stack: { prNumber: number; headRef: string } | null;
}

type Repo = ReturnType<typeof useRepo>["repo"];
type RequestConfirm = ReturnType<typeof useRequestConfirm>["request"];

function initialDescriptionMaps(initialDraft: QuickTaskDraft | undefined) {
  return initialDraft
    ? tokenizedToEditable(draftPrompt(initialDraft))
    : { tokenMap: new Map<string, string>() };
}

function useQuickTaskDrafts(repoId: Repo["_id"]) {
  const removeDraft = useMutation(api.sessions.deleteDraft).withOptimisticUpdate(
    (localStore, args) => {
      const draftArgs = { repoId };
      patchLoadedQuery(
        localStore,
        api.sessions.listDrafts,
        draftArgs,
        (cur) => draftsAfterRemove(cur, args.id),
      );
      patchLoadedQuery(
        localStore,
        api.sessions.countDrafts,
        draftArgs,
        draftCountAfterRemove,
      );
    },
  );
  const drafts = useQuery(api.sessions.listDrafts, { repoId });
  return { removeDraft, drafts };
}

function useDraftAttachmentHydration(
  activeDraft: QuickTaskDraft | null,
  attachments: ReturnType<typeof useTaskAttachments>,
) {
  const activeDraftId = activeDraft?._id ?? null;
  const draftAttachments = useQuery(
    api.sessions.listAttachments,
    activeDraftId ? { sessionId: activeDraftId } : "skip",
  );
  const [hydratedDraftId, setHydratedDraftId] =
    useState<Id<"sessions"> | null>(null);
  if (activeDraftId && draftAttachments && hydratedDraftId !== activeDraftId) {
    setHydratedDraftId(activeDraftId);
    attachments.hydrate(draftAttachments);
  }
  const loaded = hydratedDraftId === activeDraftId;
  return {
    setHydratedDraftId,
    unloadedFileIds: loaded ? [] : (activeDraft?.attachmentStorageIds ?? []),
  };
}

function useModelAndAccount(repo: Repo) {
  const defaultModel = normalizeAIModel(repo.defaultModel ?? DEFAULT_AI_MODEL);
  const defaultTraits = storedTraitsFromRepoDefaults(repo);
  const [pickedModel, setPickedModel] = useState<AIModel | null>(null);
  const [pickedTraits, setPickedTraits] = useState<Partial<StoredModelTraits>>(
    {},
  );
  const model = pickedModel ?? defaultModel;
  const traits: StoredModelTraits = { ...defaultTraits, ...pickedTraits };
  const [providerAccountId, setProviderAccountId] = useState<string | null>(
    null,
  );
  const [accountDefaulted, setAccountDefaulted] = useState(false);
  const { options: modelOptions } = useAvailableAiModels(repo._id, model);
  const {
    options: accounts,
    resolveId: resolveAccountId,
    ready: accountsReady,
  } = useProviderAccounts();

  if (accountsReady && !accountDefaulted) {
    if (!accounts.some((account) => account.id === providerAccountId)) {
      setProviderAccountId(defaultProviderAccountId(accounts, model));
    }
    setAccountDefaulted(true);
  }

  return {
    defaultModel,
    model,
    setPickedModel,
    traits,
    setPickedTraits,
    providerAccountId,
    setProviderAccountId,
    setAccountDefaulted,
    modelOptions,
    accounts,
    resolveAccountId,
  };
}

function useEffectiveProject(
  effectiveProjectId: Id<"projects"> | undefined,
  defaultBranch: string | undefined,
) {
  const effectiveProject = useQuery(
    api.projects.get,
    effectiveProjectId ? { id: effectiveProjectId } : "skip",
  );
  const branchLockedToProject = effectiveProjectId !== undefined;
  const displayBaseBranch = effectiveProject?.baseBranch ?? defaultBranch;
  return { branchLockedToProject, displayBaseBranch };
}

function VoiceInputButton({
  isListening,
  isConnecting,
  isPolishing,
  isLoading,
  onToggle,
  onWarm,
}: {
  isListening: boolean;
  isConnecting: boolean;
  isPolishing: boolean;
  isLoading: boolean;
  onToggle: () => void;
  onWarm: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant={isListening && !isConnecting ? "destructive" : "secondary"}
          onClick={onToggle}
          onPointerEnter={onWarm}
          onFocus={onWarm}
          disabled={isLoading || isPolishing}
          className="h-8 w-8"
          aria-label={
            isPolishing
              ? "Polishing transcript"
              : isConnecting
                ? "Connecting microphone"
                : isListening
                  ? "Stop voice input"
                  : "Voice input"
          }
        >
          {isConnecting || isPolishing ? (
            <Spinner variant="circle" size="sm" className="size-3.5" />
          ) : isListening ? (
            <IconPlayerStop size={14} />
          ) : (
            <IconMicrophone size={14} />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {isPolishing
          ? "Polishing…"
          : isConnecting
            ? "Connecting…"
            : isListening
              ? "Stop recording"
              : "Voice input"}
      </TooltipContent>
    </Tooltip>
  );
}

function BaseBranchBadge({
  branchLockedToProject,
  displayBaseBranch,
  baseBranch,
  setBaseBranch,
}: {
  branchLockedToProject: boolean;
  displayBaseBranch: string | undefined;
  baseBranch: string;
  setBaseBranch: (branch: string) => void;
}) {
  if (branchLockedToProject) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className={QUICK_TASK_OPTION_BADGE_CLASS}>
            <IconGitBranch size={14} />
            <span className="text-foreground">{displayBaseBranch}</span>
            <IconInfoCircle
              size={12}
              className="cursor-help text-muted-foreground"
            />
          </button>
        </TooltipTrigger>
        <TooltipContent>
          Inherited from the project&apos;s base branch
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={QUICK_TASK_OPTION_BADGE_CLASS}>
          <IconGitBranch size={14} />
          <span className="text-foreground">{baseBranch}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <BranchSelect
          value={baseBranch}
          onValueChange={setBaseBranch}
          placeholder="Select a base branch"
          className="h-8 w-full"
        />
      </PopoverContent>
    </Popover>
  );
}

function TagsPicker({
  allTags,
  selectedTags,
  tagSearch,
  setTagSearch,
  toggleTag,
  addCustomTag,
}: {
  allTags: readonly string[];
  selectedTags: string[];
  tagSearch: string;
  setTagSearch: (value: string) => void;
  toggleTag: (tag: string) => void;
  addCustomTag: (raw: string) => void;
}) {
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={QUICK_TASK_OPTION_BADGE_CLASS}>
            <IconTag size={14} />
            {selectedTags.length > 0 ? (
              <span className="text-foreground">
                {selectedTags.length} tag
                {selectedTags.length !== 1 ? "s" : ""}
              </span>
            ) : (
              <span>Tags</span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-0">
          <Command>
            <CommandInput
              placeholder="Search or create tag..."
              value={tagSearch}
              onValueChange={setTagSearch}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === ",") && tagSearch.trim()) {
                  e.preventDefault();
                  addCustomTag(tagSearch);
                }
              }}
            />
            <CommandList>
              <CommandEmpty>
                {tagSearch.trim() ? (
                  <button
                    type="button"
                    className="w-full px-2 py-1.5 text-sm text-left hover:bg-surface-secondary rounded-sm"
                    onClick={() => addCustomTag(tagSearch)}
                  >
                    Create &quot;{tagSearch.trim()}&quot;
                  </button>
                ) : (
                  "No tags"
                )}
              </CommandEmpty>
              <CommandGroup>
                {(() => {
                  const selected = new Set(selectedTags);
                  return allTags.map((tag) => (
                    <CommandItem
                      key={tag}
                      value={tag}
                      onSelect={() => toggleTag(tag)}
                    >
                      <IconTag size={14} className="text-muted-foreground" />
                      {tag}
                      {selected.has(tag) && (
                        <IconCheck size={14} className="ml-auto" />
                      )}
                    </CommandItem>
                  ));
                })()}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-1 ml-1">
          {selectedTags.map((tag) => (
            <Badge
              key={tag}
              variant="secondary"
              className="text-3xs h-8 gap-0.5 pr-0.5 sm:h-5"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                className="ml-0.5 rounded-sm px-0.5 opacity-50 transition-opacity hover:opacity-100 max-sm:flex max-sm:h-full max-sm:min-w-6 max-sm:items-center max-sm:justify-center max-sm:px-1"
                onClick={() => toggleTag(tag)}
              >
                <IconX size={10} />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </>
  );
}

function DraftRow({
  draft,
  confirmingDelete,
  requestConfirm,
  setConfirmDeleteId,
  loadDraft,
  handleDeleteDraft,
}: {
  draft: QuickTaskDraft;
  confirmingDelete: boolean;
  requestConfirm: RequestConfirm;
  setConfirmDeleteId: (id: Id<"sessions"> | null) => void;
  loadDraft: (draft: QuickTaskDraft) => void;
  handleDeleteDraft: (draftId: Id<"sessions">) => Promise<void>;
}) {
  if (confirmingDelete) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm bg-destructive/5">
        <span className="text-destructive truncate">Delete draft?</span>
        <div className="flex gap-1 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => setConfirmDeleteId(null)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="h-6 px-2 text-xs"
            onClick={() => handleDeleteDraft(draft._id)}
          >
            Delete
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="group relative flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-secondary">
      <button
        type="button"
        className="absolute inset-0 z-1 cursor-pointer focus-visible:outline-hidden"
        aria-label={`Load draft ${draft.title || "Untitled"}`}
        onClick={() => loadDraft(draft)}
      />
      <span className="flex-1 truncate">
        {draft.title || (
          <span className="text-muted-foreground italic">Untitled</span>
        )}
      </span>
      <button
        type="button"
        aria-label={`Delete draft ${draft.title || "Untitled"}`}
        title={skipConfirmTitle("Delete draft")}
        className="reveal-on-hover max-sm:hit-target relative z-2 shrink-0 rounded p-0.5 hover:bg-destructive/10 hover:text-destructive"
        onClick={() =>
          requestConfirm(
            () => setConfirmDeleteId(draft._id),
            () => {
              void handleDeleteDraft(draft._id);
            },
          )
        }
      >
        <IconTrash size={14} />
      </button>
    </div>
  );
}

function DraftsMenu({
  drafts,
  confirmDeleteId,
  ...rowProps
}: {
  drafts: QuickTaskDraft[] | undefined;
  confirmDeleteId: Id<"sessions"> | null;
  requestConfirm: RequestConfirm;
  setConfirmDeleteId: (id: Id<"sessions"> | null) => void;
  loadDraft: (draft: QuickTaskDraft) => void;
  handleDeleteDraft: (draftId: Id<"sessions">) => Promise<void>;
}) {
  if (!drafts || drafts.length === 0) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm">
          <IconFileText size={16} />
          Drafts ({drafts.length})
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <div className="px-3 py-2 border-b border-border">
          <p className="text-sm font-medium">Saved Drafts</p>
        </div>
        <div className="scrollbar max-h-56 overflow-y-auto">
          {drafts.map((draft) => (
            <div key={draft._id}>
              <DraftRow
                draft={draft}
                confirmingDelete={confirmDeleteId === draft._id}
                {...rowProps}
              />
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The New dialog's form, web: one prompt and one chip row for every new piece
 * of work. "Run now" starts a session and opens its chat; "Save for later"
 * files a task; a schedule runs it later (`sessions.submitNewWork`).
 * Closing with text keeps it as a draft.
 */
export function NewWorkForm({
  onClose,
  onSwitchRepo,
  initialDraft,
  stack,
}: NewWorkFormProps) {
  const { repo, basePath } = useRepo();
  const navigate = useNavigate();
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  const {
    baseBranch,
    setBaseBranch,
    repoDefaultBranch: defaultBranch,
  } = useBaseBranchState(initialDraft?.baseBranch ?? stack?.headRef);
  const codebases = useCodebasesSelection();
  const projects = useQuery(api.projects.list, { repoId: repo._id });
  const [description, setDescription] = useState(() =>
    initialDraft ? tokenizedToEditable(draftPrompt(initialDraft)).displayText : "",
  );
  const [busy, setBusy] = useState<"submitting" | "saving draft" | null>(null);
  const [activeDraft, setActiveDraft] = useState<QuickTaskDraft | null>(
    initialDraft ?? null,
  );
  const activeDraftId = activeDraft?._id ?? null;
  const [confirmDeleteId, setConfirmDeleteId] =
    useState<Id<"sessions"> | null>(null);
  const { request: requestConfirm } = useRequestConfirm();
  const [selectedProjectId, setSelectedProjectId] = useState<
    Id<"projects"> | undefined
  >(initialDraft?.projectId);
  const [selectedTags, setSelectedTags] = useState<string[]>(
    initialDraft?.tags ?? [],
  );
  const [tagSearch, setTagSearch] = useState("");
  const [priority, setPriority] = useState<Priority | undefined>(
    initialDraft?.priority,
  );
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [pickedPlace, setPlace] = useState<RunPlace | null>(null);
  const [formRepoId, setFormRepoId] = useState(repo._id);
  if (repo._id !== formRepoId) {
    setFormRepoId(repo._id);
    setSelectedProjectId(undefined);
    setActiveDraft(null);
    setPlace((prev) => (prev?.kind === "computer" ? { ...prev, folder: null } : prev));
  }
  const editorRef = useRef<DescriptionMentionEditorHandle>(null);
  const flags = useQuery(api.auth.getExperimentalFlags);
  const voiceEnabled = flags?.voiceDictation;
  const {
    isListening,
    isConnecting,
    toggle,
    warm: warmDictation,
  } = useGatewayDictation(setDescription);
  const { isPolishing, handleToggle } = useTranscriptPolish({
    value: description,
    setInput: setDescription,
  });
  const readiness = useDraftReadiness();

  const initialDescMaps = initialDescriptionMaps(initialDraft);

  const submitNewWork = useMutation(api.sessions.submitNewWork);
  const saveDraft = useMutation(api.sessions.saveDraft);
  const [scheduledAt, setScheduledAt] = useState<number | null>(null);
  const canUseComputer = selectedProjectId === undefined && scheduledAt === null;
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const place = canUseComputer ? livePlace(pickedPlace, computers, now) : IN_CLOUD;
  const inOwnFolder = place.kind === "computer" && place.folder !== null;
  const stackOnPrNumber =
    stack !== null && !inOwnFolder && baseBranch === stack.headRef
      ? stack.prNumber
      : null;
  const buttons = newWorkButtons({
    scheduledAt,
    stacksOnPr: stackOnPrNumber !== null,
    onComputer: place.kind === "computer",
  });
  const [moreExpanded, setMoreExpanded] = useState(false);
  const moreChips = newWorkMoreChips({
    expanded: moreExpanded,
    onComputer: place.kind === "computer",
    set: {
      priority: priority !== undefined,
      tags: selectedTags.length > 0,
      project: selectedProjectId !== undefined,
      schedule: scheduledAt !== null,
    },
  });
  const { removeDraft, drafts } = useQuickTaskDrafts(repo._id);

  const attachments = useTaskAttachments();
  const { setHydratedDraftId, unloadedFileIds } = useDraftAttachmentHydration(
    activeDraft,
    attachments,
  );

  const {
    defaultModel,
    model,
    setPickedModel,
    traits,
    setPickedTraits,
    providerAccountId,
    setProviderAccountId,
    setAccountDefaulted,
    modelOptions,
    accounts,
    resolveAccountId,
  } = useModelAndAccount(repo);

  const [isDragOver, setIsDragOver] = useState(false);
  const dragEnterDepth = useRef(0);

  const { branchLockedToProject, displayBaseBranch } = useEffectiveProject(
    selectedProjectId,
    defaultBranch,
  );

  const getDescription = () => {
    const tokenized = editorRef.current?.tokenize(description) ?? description;
    return tokenized.trim();
  };

  const resetForm = () => {
    setDescription("");
    setBaseBranch(defaultBranch);
    setPickedModel(null);
    setPickedTraits({});
    setProviderAccountId(defaultProviderAccountId(accounts, defaultModel));
    setAccountDefaulted(accounts.length > 0);
    setActiveDraft(null);
    setSelectedProjectId(undefined);
    setSelectedTags([]);
    setTagSearch("");
    setPriority(undefined);
    setScheduledAt(null);
    setPlace(null);
    setMoreExpanded(false);
    setHydratedDraftId(null);
    attachments.reset();
    readiness.reset();
  };

  const uploadFiles = async () =>
    undefinedIfEmpty([...unloadedFileIds, ...(await attachments.upload())]);

  const saveAsDraft = async (desc: string) => {
    const attachmentStorageIds = await uploadFiles();
    await saveDraft({
      id: activeDraftId ?? undefined,
      repoId: repo._id,
      description: desc || undefined,
      baseBranch: branchLockedToProject ? undefined : baseBranch,
      projectId: selectedProjectId,
      attachmentStorageIds,
    });
  };

  const handleClose = async () => {
    if (busy !== null) return;
    const desc = getDescription();
    const hasFiles =
      attachments.attachments.length > 0 || unloadedFileIds.length > 0;
    if (desc || hasFiles) {
      setBusy("saving draft");
      try {
        await catchMutationError(
          saveAsDraft(desc),
          "Couldn't save draft",
          "draft-save",
        );
      } catch {
        setBusy(null);
        return;
      }
      setBusy(null);
    }
    resetForm();
    onClose();
  };

  const handleSubmit = async (submit: NewWorkSubmit) => {
    if (!canSubmit) return;

    const linkedCodebases =
      codebases.linkedRepoIds.length > 0
        ? {
            linkedRepoIds: codebases.linkedRepoIds,
            repoGroupId: codebases.repoGroupId ?? undefined,
            installDependencies: codebases.installDependencies,
          }
        : {};
    const fields = {
      repoId: repo._id,
      draftId: activeDraftId ?? undefined,
      prompt: getDescription(),
      baseBranch: branchLockedToProject || inOwnFolder ? undefined : baseBranch,
      model,
      providerAccountId: resolveAccountId(providerAccountId) ?? null,
      ...toRunTraitArgs(traits),
      projectId: selectedProjectId,
      tags: undefinedIfEmpty(selectedTags),
      priority,
      ...linkedCodebases,
      ...(stackOnPrNumber === null ? {} : { stackOnPrNumber }),
      ...runPlaceArgs(place),
      submit,
    };
    const errorMessage =
      submit.kind === "schedule"
        ? "Couldn't schedule task. Check the time and try again."
        : submit.kind === "run"
          ? "Couldn't start"
          : "Couldn't create task";
    const sessionHref = (numId: number) =>
      toInternalRepoHref(`${basePath}/sessions/${numId}`);
    setBusy("submitting");
    let result: Awaited<ReturnType<typeof submitNewWork>>;
    try {
      const attachmentStorageIds = await uploadFiles();
      result = await catchMutationError(
        submitNewWork({ ...fields, attachmentStorageIds }),
        errorMessage,
        "task-create",
      );
    } catch {
      setBusy(null);
      return;
    }
    setBusy(null);
    resetForm();
    onClose();
    if (result.session) await navigate({ to: sessionHref(result.session.numId) });
  };

  const loadDraft = (draft: QuickTaskDraft) => {
    setDescription(draftPrompt(draft));
    setBaseBranch(draft.baseBranch ?? defaultBranch);
    setActiveDraft(draft);
    setHydratedDraftId(null);
    attachments.reset();
    setSelectedProjectId(draft.projectId);
    setSelectedTags(draft.tags ?? []);
    setPriority(draft.priority);
    readiness.reset();
  };

  const handleDeleteDraft = async (draftId: Id<"sessions">) => {
    setConfirmDeleteId(null);
    if (activeDraftId === draftId) resetForm();
    try {
      await catchMutationError(
        removeDraft({ id: draftId }),
        "Couldn't delete draft",
        "draft-delete",
      );
    } catch {
      return;
    }
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const addCustomTag = (raw: string) => {
    const value = raw.trim();
    if (!value || selectedTags.includes(value)) return;
    setSelectedTags((prev) => [...prev, value]);
    setTagSearch("");
  };

  const canSubmit = busy === null && !!description.trim() && !!displayBaseBranch;

  useShortcut("submitComposerForm", (e) => {
    e.preventDefault();
    void handleSubmit(buttons.primary.submit);
  });
  useShortcut("saveNewWorkToBoard", (e) => {
    e.preventDefault();
    if (buttons.save) void handleSubmit(buttons.save.submit);
  });

  return (
    <>
      <Dialog
        open
        onOpenChange={(v) => {
          if (!v) void handleClose();
        }}
      >
        <DialogContent
          className="isolate max-w-3xl gap-0 overflow-hidden p-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            editorRef.current?.focus();
          }}
        >
          <EvaAurora className="opacity-60" />
          <div
            className={`pt-5 transition-colors duration-[var(--motion-fast)] ${
              isDragOver ? "bg-primary/5" : ""
            }`}
            onDragEnter={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              dragEnterDepth.current += 1;
              setIsDragOver(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              dragEnterDepth.current = Math.max(0, dragEnterDepth.current - 1);
              if (dragEnterDepth.current === 0) setIsDragOver(false);
            }}
            onDrop={(e) => {
              dragEnterDepth.current = 0;
              setIsDragOver(false);
              const dropped = Array.from(e.dataTransfer.files);
              if (dropped.length === 0) return;
              e.preventDefault();
              attachments.add(dropped);
            }}
          >
            <div className="scrollbar px-5 max-h-[50dvh] overflow-y-auto">
              <DescriptionMentionEditor
                ref={editorRef}
                value={description}
                onValueChange={(next) => {
                  setDescription(next);
                  readiness.noteChange(next);
                }}
                placeholder="Describe the work… # for data, / for skills."
                ariaLabel="Describe the work"
                minHeight="min-h-[72px]"
                className="rounded-none border-0 px-0 py-2 shadow-none focus-visible:ring-0"
                initialTokenMap={initialDescMaps.tokenMap}
                completionContext={taskCompletionContext(repo)}
                onImageFiles={attachments.add}
                onLargeTextPaste={(text) =>
                  attachPastedTextIfLarge(
                    text,
                    attachments.attachments.length,
                    attachments.add,
                  )
                }
              />
            </div>

            <DraftReadinessBanner
              result={readiness.resultFor(description)}
              onDismiss={readiness.dismiss}
              className="mx-5 mb-2"
            />

            <TaskFilesSection
              attachments={attachments.attachments}
              onRemove={attachments.remove}
              onReplace={attachments.replace}
              draftTaskId={activeDraftId}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 px-5 py-3">
            {voiceEnabled === true ? (
              <VoiceInputButton
                isListening={isListening}
                isConnecting={isConnecting}
                isPolishing={isPolishing}
                isLoading={busy !== null}
                onToggle={() => handleToggle({ isListening, toggle })}
                onWarm={warmDictation}
              />
            ) : null}
            <AttachFilesChip onAdd={attachments.add} />
            <CodebasesPicker onSwitchRepo={onSwitchRepo} />

            {simpleModelPicker ? null : (
              <ModelSelectWithTraits
                value={model}
                options={modelOptions}
                onValueChange={(next) => {
                  setPickedModel(next);
                  setProviderAccountId(
                    providerAccountIdForModel(
                      accounts,
                      providerAccountId,
                      next,
                    ),
                  );
                }}
                accounts={accounts}
                accountId={providerAccountId}
                onAccountChange={setProviderAccountId}
                traits={traits}
                onTraitsChange={(partial) =>
                  setPickedTraits((prev) => ({ ...prev, ...partial }))
                }
                className={QUICK_TASK_OPTION_BADGE_CLASS}
              />
            )}

            {inOwnFolder ? null : (
              <BaseBranchBadge
                branchLockedToProject={branchLockedToProject}
                displayBaseBranch={displayBaseBranch}
                baseBranch={baseBranch}
                setBaseBranch={setBaseBranch}
              />
            )}
            {canUseComputer ? (
              <ComputerPicker
                value={place.kind === "computer" ? place.computerId : null}
                onChange={(computerId) =>
                  setPlace(
                    computerId === null
                      ? IN_CLOUD
                      : { kind: "computer", computerId, folder: null },
                  )
                }
              />
            ) : null}
            {place.kind === "computer" ? (
              <FolderPicker
                computerId={place.computerId}
                repo={repo}
                value={place.folder}
                onChange={(folder) => setPlace({ ...place, folder })}
              />
            ) : null}
            {moreChips.shown.priority ? (
              <PriorityPicker
                value={priority}
                onChange={setPriority}
                className={QUICK_TASK_OPTION_BADGE_CLASS}
              />
            ) : null}
            {moreChips.shown.tags ? (
              <TagsPicker
                allTags={TASK_TAGS}
                selectedTags={selectedTags}
                tagSearch={tagSearch}
                setTagSearch={setTagSearch}
                toggleTag={toggleTag}
                addCustomTag={addCustomTag}
              />
            ) : null}
            {moreChips.shown.project ? (
              <ProjectPicker
                projects={projects}
                selectedProjectId={selectedProjectId}
                setSelectedProjectId={setSelectedProjectId}
                open={projectPickerOpen}
                setOpen={setProjectPickerOpen}
                onCreateProject={() => setIsCreatingProject(true)}
              />
            ) : null}
            {moreChips.shown.schedule ? (
              <ScheduleChip value={scheduledAt} onChange={setScheduledAt} />
            ) : null}
            {moreChips.showMore ? (
              <button
                type="button"
                className={QUICK_TASK_OPTION_BADGE_CLASS}
                aria-label="More options: priority, tags, project, schedule"
                onClick={() => setMoreExpanded(true)}
              >
                <IconDots size={14} />
                More
              </button>
            ) : null}
            {stackOnPrNumber === null ? null : (
              <span className={QUICK_TASK_OPTION_BADGE_CLASS}>
                <IconStack2 size={14} aria-hidden />
                <span className="text-foreground">
                  Stacks on #{stackOnPrNumber}
                </span>
              </span>
            )}
          </div>

          <DialogFooter className="flex-col-reverse gap-2 px-5 py-3 sm:flex-row sm:justify-between">
            <div>
              <DraftsMenu
                drafts={drafts}
                confirmDeleteId={confirmDeleteId}
                requestConfirm={requestConfirm}
                setConfirmDeleteId={setConfirmDeleteId}
                loadDraft={loadDraft}
                handleDeleteDraft={handleDeleteDraft}
              />
            </div>
            <div className="flex items-center gap-2">
              {buttons.save === null ? null : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (buttons.save) void handleSubmit(buttons.save.submit);
                  }}
                  disabled={!canSubmit}
                >
                  {buttons.save.label}
                  <ShortcutKbd
                    id="saveNewWorkToBoard"
                    className="ml-1.5 border-0 bg-transparent p-0 text-current opacity-60"
                  />
                </Button>
              )}
              <Button
                onClick={() => void handleSubmit(buttons.primary.submit)}
                disabled={!canSubmit}
              >
                {busy === "submitting" && <Spinner size="sm" />}
                {buttons.primary.label}
                <ShortcutKbd
                  id="submitComposerForm"
                  className="ml-1.5 border-0 bg-transparent p-0 text-current opacity-60"
                />
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <NewProjectModal
        isOpen={isCreatingProject}
        onClose={() => setIsCreatingProject(false)}
        onCreated={(id) => setSelectedProjectId(id)}
      />
    </>
  );
}
