import { api, type Id } from "@eva/backend";
import {
  FALLBACK_GIT_BASE_BRANCH,
  PRIORITY_LABELS,
  PRIORITY_ORDER,
  type Priority,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { ProjectStatus } from "@eva/shared/projectStatus";
import { canSwitchToProjectBranch, PROJECT_STAGE_LABELS, USE_PROJECT_BRANCH_LABEL } from "@eva/shared/projectView";
import { IconArrowUpRight, IconCalendar, IconGitBranch, IconTag, IconUser, IconUsers } from "@tabler/icons-react-native";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { SheetRow, Textarea, UserAvatar } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import dayjs from "dayjs";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ProjectChatProvider, renderChatLink } from "@/chat/DocLinkText";
import { FooterSheet } from "@/chat/ComposerFooter";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { ProjectProgress, ProjectStageCounts } from "@/projects/ProjectProgress";
import { ProjectModelBudget } from "@/projects/ProjectModelBudget";
import { ProjectProgressChart } from "@/projects/ProjectProgressChart";
import { PriorityIcon } from "@/quickTasks/PriorityIcon";
import { userLabel } from "@/quickTasks/QuickTaskListOptions";
import { FieldGroup, FieldRow } from "@/ui/FieldRows";
import { useScheme } from "@/ui/theme";

type Project = NonNullable<FunctionReturnType<typeof api.projects.get>>;
type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];
type User = FunctionReturnType<typeof api.users.listAll>[number];

export function ProjectOverview({
  project,
  repo,
  users,
  status,
}: {
  project: Project;
  repo: Repo;
  users: User[] | undefined;
  status: ProjectStatus | undefined;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const router = useRouter();
  const summaryDoc = useQuery(api.projects.getSummaryDoc, { projectId: project._id });
  const currentUserId = useQuery(api.auth.me, {});
  const updateProject = useMutation(api.projects.update);
  const switchToProjectBranch = useMutation(api.projects.switchToProjectBranch);
  const [contextFrom, setContextFrom] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"priority" | "lead" | null>(null);
  const readOnly = project.archivedAt !== undefined;
  const openSheet = (next: "priority" | "lead") => (readOnly ? undefined : () => setSheet(next));
  const saveContext = (value: string) => {
    setContextFrom(null);
    const description = value.trim();
    if (value === contextFrom || description === (project.description ?? "")) return;
    updateProject({ id: project._id, description }).catch(() => toast.error("Couldn't save project context"));
  };
  const update = (fields: Omit<Parameters<typeof updateProject>[0], "id">, failure: string) => {
    setSheet(null);
    updateProject({ id: project._id, ...fields }).catch(() => toast.error(failure));
  };
  const userById = (id: Id<"users"> | undefined) => (id ? users?.find((user) => user._id === id) : undefined);
  const lead = userById(project.projectLead);
  const creator = userById(project.userId);
  const stage = status ? { ...projectStageAppearance(status.stage, scheme), label: PROJECT_STAGE_LABELS[status.stage] } : undefined;
  const baseBranch = project.baseBranch ?? repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH;
  const memberCount = project.members?.length ?? 0;
  const dateRange = [project.projectStartDate, project.projectEndDate]
    .map((date) => (date === undefined ? undefined : dayjs(date).format("MMM D, YYYY")))
    .filter(Boolean)
    .join(" – ");
  const muted = theme.mutedForeground;

  return (
    <KeyboardAwareScrollView
      bottomOffset={16}
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 }}
    >
      <Text accessibilityRole="header" className="font-instrument-sans-medium text-lg" style={{ fontWeight: "500", color: theme.foreground }}>
        {project.title}
      </Text>
      <View className="mt-4 gap-1">
        <Text className="font-instrument-sans-medium text-xs" style={{ color: muted, fontWeight: "500" }}>
          Project context
        </Text>
        {contextFrom !== null ? (
          <Textarea
            autoFocus
            defaultValue={contextFrom}
            accessibilityLabel="Project context"
            onEndEditing={(event) => saveContext(event.nativeEvent.text)}
          />
        ) : (
          <Pressable
            accessibilityRole={readOnly ? "text" : "button"}
            accessibilityLabel={readOnly ? "Project context" : "Edit project context"}
            disabled={readOnly}
            onPress={() => setContextFrom(project.description ?? "")}
            className="active:opacity-70"
          >
            {project.description ? (
              <Markdown>{project.description}</Markdown>
            ) : (
              <Text className="font-instrument-sans text-sm" style={{ color: muted }}>
                No project context yet.
              </Text>
            )}
          </Pressable>
        )}
      </View>
      {status ? (
        <View className="mt-4 gap-3">
          <ProjectStageCounts status={status} />
          <ProjectProgress status={status} />
        </View>
      ) : null}
      <ProjectProgressChart projectId={project._id} />
      {summaryDoc ? (
        <View className="mt-3 gap-2 rounded-xl p-4" style={{ backgroundColor: theme.card }}>
          <View className="flex-row items-center justify-between gap-3">
            <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ fontWeight: "500", color: theme.foreground }}>
              {summaryDoc.title}
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`Open ${summaryDoc.title}`}
              onPress={() => router.push({ pathname: "/doc/[docId]", params: { docId: summaryDoc._id, repo: repo._id } })}
              hitSlop={8}
              className="flex-row items-center gap-1 active:opacity-70"
            >
              <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
                Open
              </Text>
              <IconArrowUpRight size={14} color={muted} />
            </Pressable>
          </View>
          <ProjectChatProvider value={{ projectId: project._id, repoId: repo._id }}>
            <Markdown renderLink={renderChatLink}>{summaryDoc.content}</Markdown>
          </ProjectChatProvider>
        </View>
      ) : null}

      <FieldGroup title="Properties">
        {stage ? (
          <FieldRow label="Status" icon={<stage.icon size={16} color={stage.text} />} value={stage.label} color={stage.text} />
        ) : null}
        <FieldRow
          label="Priority"
          icon={<PriorityIcon level={project.priority} />}
          value={project.priority ? PRIORITY_LABELS[project.priority] : "Priority"}
          color={project.priority ? undefined : muted}
          onPress={openSheet("priority")}
        />
        <FieldRow
          label="Project Lead"
          icon={<IconUser size={16} color={muted} />}
          value={lead ? (userLabel(lead) ?? "Unknown") : project.projectLead ? "Unknown" : "Project Lead"}
          color={project.projectLead ? undefined : muted}
          onPress={openSheet("lead")}
        />
        <FieldRow
          label="Members"
          icon={<IconUsers size={16} color={muted} />}
          value={memberCount > 0 ? `${memberCount} member${memberCount > 1 ? "s" : ""}` : "Members"}
          color={memberCount > 0 ? undefined : muted}
        />
        <FieldRow label="Base branch for all tasks in this project" icon={<IconGitBranch size={16} color={muted} />} value={baseBranch} />
        {canSwitchToProjectBranch(project) ? (
          <FieldRow
            label="Project branch"
            icon={<IconGitBranch size={16} color={muted} />}
            value={USE_PROJECT_BRANCH_LABEL}
            onPress={() => {
              switchToProjectBranch({ id: project._id }).catch(() => toast.error("Couldn't switch to the project branch"));
            }}
          />
        ) : null}
      </FieldGroup>
      <ProjectModelBudget projectId={project._id} repoId={project.repoId} readOnly={readOnly} />
      <FieldGroup title="Dates">
        <FieldRow label="Dates" icon={<IconCalendar size={16} color={muted} />} value={dateRange || "No dates"} color={dateRange ? undefined : muted} />
      </FieldGroup>
      <FieldGroup title="Labels">
        <FieldRow
          label="Labels"
          icon={<IconTag size={16} color={muted} />}
          value={project.tags && project.tags.length > 0 ? project.tags.join(", ") : "No labels"}
          color={project.tags && project.tags.length > 0 ? undefined : muted}
        />
      </FieldGroup>
      <FieldGroup title="Created">
        <FieldRow
          label="Created"
          icon={creator ? <UserAvatar user={creator} size={16} /> : undefined}
          value={[creator ? userLabel(creator) : undefined, dayjs(project._creationTime).format("DD/MM/YYYY HH:mm")].filter(Boolean).join(" · ")}
          color={muted}
        />
      </FieldGroup>

      <FooterSheet open={sheet === "priority"} onOpenChange={(open) => setSheet(open ? "priority" : null)} title="Priority">
        <SheetRow
          leading={<PriorityIcon level={undefined} size={20} />}
          title="No priority"
          active={project.priority === undefined}
          onPress={() => update({ priority: null }, "Couldn't change the priority")}
        />
        {PRIORITY_ORDER.map((option: Priority) => (
          <SheetRow
            key={option}
            leading={<PriorityIcon level={option} size={20} />}
            title={PRIORITY_LABELS[option]}
            active={project.priority === option}
            onPress={() => update({ priority: option }, "Couldn't change the priority")}
          />
        ))}
      </FooterSheet>
      <FooterSheet open={sheet === "lead"} onOpenChange={(open) => setSheet(open ? "lead" : null)} title="Project Lead">
        <SheetRow title="Unassigned" active={project.projectLead === undefined} onPress={() => update({ projectLead: null }, "Couldn't set the lead")} />
        {(users ?? []).map((user) => (
          <SheetRow
            key={user._id}
            leading={<UserAvatar user={user} size={20} />}
            title={`${userLabel(user) ?? "Unknown"}${user._id === currentUserId ? " (you)" : ""}`}
            active={project.projectLead === user._id}
            onPress={() => update({ projectLead: user._id }, "Couldn't set the lead")}
          />
        ))}
      </FooterSheet>
    </KeyboardAwareScrollView>
  );
}
