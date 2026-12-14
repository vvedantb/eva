import { api, type Id } from "@eva/backend";
import { IconFolder } from "@tabler/icons-react-native";
import { Button, Input, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { SegmentedTabs } from "@/ui/SegmentedTabs";

type Project = FunctionReturnType<typeof api.projects.list>[number];
type Mode = "new" | "existing";

const MODES: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: "new", label: "New Project" },
  { value: "existing", label: "Existing Project" },
];

/**
 * The web "Group into Project" (`GroupTasksModal`) as a sheet: New Project
 * (a title, then Create Project: `projects.createFromTasks`, which opens the
 * new project) or Existing Project (a tap adds the tasks:
 * `agentTasks.assignToProject`). The tasks keep their selection order; the
 * web's drag to reorder is not here.
 */
export function GroupTasksSheet({
  open,
  onOpenChange,
  repoId,
  taskIds,
  projects,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repoId: Id<"githubRepos">;
  taskIds: Id<"agentTasks">[];
  projects: Project[] | undefined;
  onDone: () => void;
}) {
  const router = useRouter();
  const createFromTasks = useMutation(api.projects.createFromTasks);
  const assignToProject = useMutation(api.agentTasks.assignToProject);
  const [mode, setMode] = useState<Mode>("new");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const count = taskIds.length;
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setTitle("");
  };

  const create = () => {
    const trimmed = title.trim();
    if (!trimmed || count === 0) return;
    setBusy(true);
    createFromTasks({ repoId, title: trimmed, taskIds })
      .then((projectId) => {
        toast.success("Project created", { id: "project-create-from-tasks" });
        close(false);
        onDone();
        router.push({ pathname: "/project/[projectId]", params: { projectId } });
      })
      .catch(() => toast.error("Couldn't create project", { id: "project-create-from-tasks" }))
      .then(() => setBusy(false));
  };

  const addTo = (projectId: Id<"projects">) => {
    close(false);
    onDone();
    assignToProject({ taskIds, projectId })
      .then(() => toast.success(`Added ${count} task${count === 1 ? "" : "s"} to project`, { id: "tasks-add-to-project" }))
      .catch(() => toast.error("Couldn't add tasks to project", { id: "tasks-add-to-project" }));
  };

  return (
    <FooterSheet
      open={open}
      onOpenChange={close}
      title={`Group ${count} task${count === 1 ? "" : "s"} into project`}
      header={
        <View className="px-2">
          <SegmentedTabs value={mode} options={MODES} onChange={setMode} />
        </View>
      }
    >
      {mode === "new" ? (
        <View className="gap-3 px-2 pt-1">
          <Input
            accessibilityLabel="Project title"
            placeholder="e.g. Bug fixes, UI improvements..."
            value={title}
            onChangeText={setTitle}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={create}
          />
          <Button onPress={create} disabled={busy || !title.trim() || count === 0} loading={busy}>
            Create Project
          </Button>
        </View>
      ) : (projects ?? []).length === 0 ? (
        <SheetRow title="No projects" disabled onPress={() => undefined} />
      ) : (
        (projects ?? []).map((project) => (
          <SheetRow key={project._id} icon={IconFolder} title={project.title} onPress={() => addTo(project._id)} />
        ))
      )}
    </FooterSheet>
  );
}
