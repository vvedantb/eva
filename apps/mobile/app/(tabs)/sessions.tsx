import { BOARD_SHOWS } from "@eva/shared";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { WorkBoard } from "@/work/WorkBoard";
import { WorkHeader } from "@/work/WorkHeader";
import { WorkList } from "@/work/WorkList";
import { WorkListOptionsButton } from "@/work/WorkListOptions";
import { WORK_VIEWS, type WorkView } from "@/work/workViews";

export default function WorkScreen() {
  const router = useRouter();
  const { section, show } = useLocalSearchParams<{ section?: string; show?: string }>();
  const lastView = lastTabSection.useValue("sessions");
  const view = WORK_VIEWS[sectionIndex(WORK_VIEWS, section ?? lastView ?? undefined)]?.id ?? "list";
  const initialShow = BOARD_SHOWS.find((option) => option === show) ?? "all";
  const showView = (next: WorkView) => {
    lastTabSection.set("sessions", next);
    router.setParams({ section: next, show: undefined });
  };
  const header = (options: ReactNode) => <WorkHeader view={view} options={options} onViewChange={showView} />;

  return (
    <TabScreen>
      {view === "board" ? (
        <WorkBoard key={initialShow} initialShow={initialShow} header={header} onViewChange={showView} />
      ) : (
        <>
          {header(<WorkListOptionsButton onViewChange={showView} />)}
          <WorkList onViewChange={showView} />
        </>
      )}
    </TabScreen>
  );
}
