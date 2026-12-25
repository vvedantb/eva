import { useId, useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Doc } from "@eva/backend";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { LazyAutomationCronField } from "./_components/LazyAutomationCronField";
import {
  Button,
  Input,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  tokenTransition,
  ConfirmSkipHint,
  skipConfirmTitle,
  useRequestConfirm,
  SettingsField,
  SettingsStack,
  SettingsToggleRow,
  SettingsSection,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import { m } from "motion/react";
import { IconPlayerPlay, IconTrash } from "@tabler/icons-react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { AutomationDeleteDialog } from "./_components/AutomationDeleteDialog";
import { SystemAutomationSettings } from "./_components/SystemAutomationSettings";
import { AutomationModelSection } from "./_components/AutomationModelSection";
import { EmailSettingsRows } from "./_components/EmailSettingsRows";
import { VideoSettingsRow } from "./_components/VideoSettingsRow";
import { TriggerSection } from "./_components/TriggerSection";
import { useDraftField } from "@eva/shared/draftField";
import { canRunByHand } from "@eva/shared/automations";
import { automationTriggerOf } from "./_components/trigger";
import { LatestRun, RunHistory } from "./_components/RunAccordion";
import { useRepo } from "@/lib/contexts/RepoContext";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import { entityPathSegment } from "@/lib/numId";
import { isAutomationTab, type AutomationTab } from "@/lib/search-params";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { catchMutationError } from "@/lib/utils/mutationToast";

type Automation = Doc<"automations">;

interface AutomationClientProps {
  automation: Automation;
  repoOwner: string;
  repoName: string;
  activeTab: AutomationTab;
}

export function AutomationClient({
  automation,
  repoOwner,
  repoName,
  activeTab,
}: AutomationClientProps) {
  const navigate = useNavigate();
  const { basePath } = useRepo();
  const updateAutomation = useMutation(api.automations.update);
  const runNow = useMutation(api.automations.runNow);
  const runs = useQuery(api.automations.listRuns, {
    automationId: automation._id,
  });
  const hasActiveRun = runs?.some(
    (r) => r.status === "queued" || r.status === "running",
  );
  useEntityDocumentTitle(automation.title);

  return (
    <PageWrapper
      stableScrollbarGutter
      title={
        <div className="flex items-center gap-2 sm:gap-3">
          <MarqueeOnHover className="min-w-0">
            {automation.title}
          </MarqueeOnHover>
          <Switch
            checked={automation.enabled}
            onCheckedChange={(enabled) =>
              catchMutationError(
                updateAutomation({ id: automation._id, enabled }),
                "Couldn't update automation",
                "automation-enabled",
              )
            }
            aria-label={
              automation.enabled ? "Disable automation" : "Enable automation"
            }
          />
        </div>
      }
      headerRight={
        !canRunByHand(automation.trigger) ? null : (
          <Button
            size="sm"
            variant="outline"
            disabled={hasActiveRun === true || !automation.description}
            onClick={() =>
              catchMutationError(
                runNow({ automationId: automation._id }),
                "Couldn't start run",
                "automation-run-now",
              )
            }
          >
            <IconPlayerPlay size={14} />
            Run Now
          </Button>
        )
      }
      tabs={
        <Tabs
          value={activeTab}
          onValueChange={(v) => {
            if (isAutomationTab(v)) {
              const segment = entityPathSegment(automation);
              if (!segment) return;
              void navigate({
                to: toInternalRepoHref(
                  `${basePath}/automations/${segment}/${v}`,
                ),
              });
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="latest">Latest</TabsTrigger>
            <TabsTrigger value="run-history">Run History</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="flex flex-col gap-4">
        <m.div
          initial={false}
          animate={{ opacity: activeTab === "latest" ? 1 : 0 }}
          transition={tokenTransition.fast}
          className={activeTab !== "latest" ? "hidden" : undefined}
        >
          <LatestRun
            run={runs?.[0]}
            loading={runs === undefined}
            automation={automation}
            repoOwner={repoOwner}
            repoName={repoName}
          />
        </m.div>

        <m.div
          initial={false}
          animate={{ opacity: activeTab === "run-history" ? 1 : 0 }}
          transition={tokenTransition.fast}
          className={activeTab !== "run-history" ? "hidden" : undefined}
        >
          <RunHistory
            runs={runs?.slice(1)}
            automation={automation}
            repoOwner={repoOwner}
            repoName={repoName}
          />
        </m.div>

        <m.div
          initial={false}
          animate={{ opacity: activeTab === "settings" ? 1 : 0 }}
          transition={tokenTransition.fast}
          className={activeTab !== "settings" ? "hidden" : undefined}
        >
          {automation.systemKey === undefined ? (
            <SettingsForm
              key={automation._id}
              automation={automation}
              repoOwner={repoOwner}
              repoName={repoName}
            />
          ) : (
            <SystemAutomationSettings
              automation={automation}
              systemKey={automation.systemKey}
              repoOwner={repoOwner}
              repoName={repoName}
            />
          )}
        </m.div>
      </div>
    </PageWrapper>
  );
}

function SettingsForm({
  automation,
  repoOwner,
  repoName,
}: {
  automation: Automation;
  repoOwner: string;
  repoName: string;
}) {
  const { repo, repoId } = useRepo();
  const siblingApps = useQuery(api.githubRepos.listSiblingApps, {
    repoId,
  });
  const isMonorepo =
    repo.parentRepoId !== undefined || (siblingApps?.length ?? 0) > 0;

  const navigate = useNavigate();
  const updateAutomation = useMutation(
    api.automations.update,
  ).withOptimisticUpdate((localStore, args) => {
    if (automation.numId === undefined) return;
    const q = { repoId, numId: automation.numId };
    const {
      id: _id,
      contextRepoId: _contextRepoId,
      providerAccountId,
      ...fields
    } = args;
    patchLoadedQuery(
      localStore,
      api.automations.getByNumId,
      q,
      (current) =>
        current && {
          ...current,
          ...fields,
          ...(providerAccountId === undefined
            ? {}
            : { providerAccountId: providerAccountId ?? undefined }),
        },
    );
  });
  const removeAutomation = useMutation(
    api.automations.remove,
  ).withOptimisticUpdate((localStore, args) => {
    patchLoadedQuery(localStore, api.automations.list, { repoId }, (list) =>
      list.filter((a) => a._id !== args.id),
    );
  });
  const [isDeleting, setIsDeleting] = useState(false);
  const router = useRouter();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const titleFieldId = useId();
  const promptFieldId = useId();

  const save = (
    fields: Omit<Parameters<typeof updateAutomation>[0], "id">,
  ) =>
    updateAutomation({ id: automation._id, ...fields }).then(
      () => undefined,
      (error) => {
        toast.error("Couldn't save changes", { id: "automation-saved" });
        throw error;
      },
    );
  const commit = (fields: Parameters<typeof save>[0]) =>
    save(fields).catch(() => undefined);
  const titleField = useDraftField(automation.title, (title) =>
    save({ title }),
  );
  const promptField = useDraftField(
    automation.description ?? "",
    (description) => save({ description }),
  );

  const handleDelete = async () => {
    setIsDeleting(true);
    const { pathname } = router.state.location;
    try {
      await catchMutationError(
        removeAutomation({ id: automation._id }),
        "Couldn't delete automation",
        "automation-delete",
      );
      if (router.state.location.pathname === pathname) {
        void navigate({
          to: "/$owner/$repo/automations",
          params: { owner: repoOwner, repo: repoName },
        });
      }
    } catch {
      setIsDeleting(false);
      return;
    }
    setIsDeleting(false);
  };

  return (
    <SettingsStack>
      <TriggerSection
        trigger={automationTriggerOf(automation)}
        onChange={(trigger) => commit({ trigger })}
        schedule={
          <LazyAutomationCronField
            cronSchedule={automation.cronSchedule}
            onSave={(cronSchedule) => commit({ cronSchedule })}
          />
        }
      />

      <SettingsSection title="Description" bodyClassName="grid gap-5">
        <SettingsField label="Title" htmlFor={titleFieldId}>
          <Input
            id={titleFieldId}
            placeholder="Automation title"
            value={titleField.value}
            onChange={(e) => titleField.setDraft(e.target.value)}
            onBlur={titleField.commit}
          />
        </SettingsField>
        <SettingsField
          label="Prompt"
          htmlFor={promptFieldId}
        >
          <Textarea
            id={promptFieldId}
            className="min-h-[120px]"
            placeholder="Describe what this automation should do..."
            value={promptField.value}
            onChange={(e) => promptField.setDraft(e.target.value)}
            onBlur={promptField.commit}
          />
        </SettingsField>
      </SettingsSection>

      <SettingsSection title="Behaviour" bodyVariant="list">
        {isMonorepo ? (
          <SettingsToggleRow
            title="Share across apps"
            description="Show and run this automation from every app in the monorepo."
            action={
              <Switch
                checked={automation.shared === true}
                onCheckedChange={(next) =>
                  commit({ contextRepoId: repoId, shared: next })
                }
                aria-label="Share across apps"
              />
            }
          />
        ) : null}
        <SettingsToggleRow
          title="Report only"
          description="Analyze and report without making code changes, branches, or PRs."
          action={
            <Switch
              checked={automation.readOnly === true}
              onCheckedChange={(next) =>
                commit(
                  next
                    ? { readOnly: true }
                    : { readOnly: false, actionsEnabled: false },
                )
              }
              aria-label="Report only"
            />
          }
        />
        {automation.readOnly === true ? (
          <SettingsToggleRow
            title="Actions"
            description="Parse findings into actionable items you can convert to tasks."
            action={
              <Switch
                checked={automation.actionsEnabled === true}
                onCheckedChange={(next) => commit({ actionsEnabled: next })}
                aria-label="Actions"
              />
            }
          />
        ) : null}
        <EmailSettingsRows automation={automation} commit={commit} />
        <VideoSettingsRow automation={automation} commit={commit} />
      </SettingsSection>

      <AutomationModelSection automation={automation} commit={commit} />

      <SettingsSection
        title="Delete automation"
        description="Permanently remove this automation and all its run history."
        bodyVariant="compact"
        bodyClassName="flex justify-end"
      >
        <Button
          variant="destructive"
          size="sm"
          title={skipConfirmTitle("Delete")}
          onClick={(event) =>
            requestConfirm(
              () => setShowDeleteDialog(true),
              () => {
                void handleDelete();
              },
              event,
            )
          }
        >
          <IconTrash size={14} />
          Delete
          <ConfirmSkipHint />
        </Button>
      </SettingsSection>

      <AutomationDeleteDialog
        automation={
          showDeleteDialog
            ? { id: automation._id, title: automation.title }
            : null
        }
        onClose={() => setShowDeleteDialog(false)}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />
    </SettingsStack>
  );
}
