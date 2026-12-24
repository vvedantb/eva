import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ProjectsBoardSection } from "@/projects/ProjectsBoardSection";
import { SessionsBoard } from "@/sessions/SessionsBoard";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { WorkHeader } from "@/work/WorkHeader";
import { WorkList } from "@/work/WorkList";
import { WorkListOptionsButton } from "@/work/WorkListOptions";
import { WORK_VIEWS, type WorkView } from "@/work/workViews";

export default function WorkScreen() {
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const lastView = lastTabSection.useValue("sessions");
  const view = WORK_VIEWS[sectionIndex(WORK_VIEWS, section ?? lastView ?? undefined)]?.id ?? "list";
  const showView = (next: WorkView) => {
    lastTabSection.set("sessions", next);
    router.setParams({ section: next });
  };
  const header = (options: ReactNode) => <WorkHeader view={view} options={options} onViewChange={showView} />;

  return (
    <TabScreen>
      {view === "board" ? (
        <SessionsBoard header={header} onViewChange={showView} />
      ) : view === "projects" ? (
        <ProjectsBoardSection header={header} onViewChange={showView} />
      ) : (
        <>
          {header(<WorkListOptionsButton onViewChange={showView} />)}
          <WorkList onViewChange={showView} />
        </>
      )}
    </TabScreen>
  );
}
