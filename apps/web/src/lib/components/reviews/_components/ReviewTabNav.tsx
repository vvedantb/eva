import { Tabs, TabsList, TabsTrigger } from "@vvedantb/ui";
import { isReviewTab, type ReviewTab } from "@/lib/search-params";
import { REVIEW_TAB_LABEL } from "./reviewTabMeta";

export function ReviewTabNav({
  tabs,
  activeTab,
  onTabChange,
  controlsRef,
  warmCode,
}: {
  tabs: readonly ReviewTab[];
  activeTab: ReviewTab;
  onTabChange: (tab: ReviewTab) => void;
  controlsRef: (element: HTMLElement | null) => void;
  warmCode: () => void;
}) {
  return (
    <nav
      aria-label="Pull request tabs"
      className="flex min-h-12 min-w-0 items-center gap-2 px-4 py-2"
    >
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (isReviewTab(value)) onTabChange(value);
        }}
      >
        <TabsList
          size="sm"
          className="h-8 shrink-0 gap-0.5 p-0 shadow-none [&_.t-tab]:text-sm"
        >
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              onPointerEnter={tab === "diffs" ? warmCode : undefined}
              onFocus={tab === "diffs" ? warmCode : undefined}
            >
              {REVIEW_TAB_LABEL[tab]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div
        ref={controlsRef}
        className="ml-auto flex shrink-0 items-center gap-1"
      />
    </nav>
  );
}
