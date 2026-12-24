import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconChevronLeft, IconFolder, IconPlus } from "@tabler/icons-react-native";
import { PageHeader } from "@vvedantb/native-ui/layout";
import { HeaderIconButton, MenuSheet, SheetRow } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useOpenNewWork } from "@/sessions/SessionsBoard";
import { useScheme } from "@/ui/theme";
import type { WorkView } from "@/work/workViews";

const TITLES: Record<WorkView, string> = {
  list: "Work",
  board: "Sessions",
  projects: "Projects",
};

/** The Work tab's header: a board has a way back to the list; New starts a session, or a project on the projects board. */
export function WorkHeader({
  view,
  options,
  onViewChange,
}: {
  view: WorkView;
  options: ReactNode;
  onViewChange: (view: WorkView) => void;
}) {
  const router = useRouter();
  const openNewSession = useOpenNewWork();
  const openNewProject = () => router.push("/project/new");
  const foreground = EVA_THEME[useScheme()].foreground;
  return (
    <PageHeader
      title={TITLES[view]}
      leading={
        view === "list" ? undefined : (
          <HeaderIconButton label="Back to Work" onPress={() => onViewChange("list")}>
            <IconChevronLeft size={18} color={foreground} />
          </HeaderIconButton>
        )
      }
      action={
        <View className="flex-row items-center gap-2">
          {options}
          <HeaderIconButton
            label={view === "projects" ? "New project" : "New session"}
            onPress={view === "projects" ? openNewProject : openNewSession}
          >
            <IconPlus size={18} color={foreground} />
          </HeaderIconButton>
          {view === "list" ? <MoreWaysToStart onNewProject={openNewProject} /> : null}
        </View>
      }
    />
  );
}

function MoreWaysToStart({ onNewProject }: { onNewProject: () => void }) {
  const foreground = EVA_THEME[useScheme()].foreground;
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderIconButton label="More ways to start" onPress={() => setOpen(true)}>
        <IconChevronDown size={18} color={foreground} />
      </HeaderIconButton>
      <MenuSheet open={open} onOpenChange={setOpen} title="New">
        <SheetRow
          icon={IconFolder}
          title="New project"
          onPress={() => {
            setOpen(false);
            onNewProject();
          }}
        />
      </MenuSheet>
    </>
  );
}
