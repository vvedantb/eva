import { useState, useEffect, useRef } from "react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import type { OptimisticLocalStore } from "convex/browser";
import { useMutation } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import { entityPathSegment } from "@/lib/numId";
import { useRepo } from "@/lib/contexts/RepoContext";
import { isDocViewerTab, type DocViewerTab } from "@/lib/search-params";
import {
  Button,
  CrossfadeIcon,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  Tabs,
  TabsBar,
  TabsContent,
  TabsList,
  TabsTrigger,
  tokenTransition,
  RelativeDateTime,
} from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import {
  IconCheck,
  IconCopy,
  IconSettings,
  IconHistory,
  IconPencilCheck,
} from "@tabler/icons-react";
import { DocContentTab } from "./DocContentTab";
import { toggleDocSidePanel, type DocSidePanel } from "./docSidePanel";
import { HtmlPreviewFrame } from "./HtmlPreviewFrame";
import { DocModeSwitcher } from "./DocModeSwitcher";
import { DocPresenceFacepile } from "./DocPresenceFacepile";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;

function applyDocUpdateOptimistically(
  localStore: OptimisticLocalStore,
  args: FunctionArgs<typeof api.docs.update>,
) {
  patchLoadedQuery(
    localStore,
    api.docs.get,
    { id: args.id },
    (current) => current && { ...current, ...args, updatedAt: Date.now() },
  );
}

export function DocPrdViewer({
  doc,
  activeTab,
}: {
  doc: Doc;
  activeTab: DocViewerTab;
}) {
  const navigate = useNavigate();
  const { basePath } = useRepo();
  const [copied, setCopied] = useState(false);
  const [sidePanel, setSidePanel] = useState<DocSidePanel>(null);
  const [suggestionCount, setSuggestionCount] = useState(0);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toggleHistory = () =>
    setSidePanel((current) => toggleDocSidePanel(current, "history"));
  const toggleSuggestions = () =>
    setSidePanel((current) => toggleDocSidePanel(current, "suggestions"));

  const handleDocTabChange = (value: string) => {
    if (!isDocViewerTab(value)) return;
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/documents/${entityPathSegment(doc) ?? ""}/${value}`,
      ),
      search: (prev) => prev,
    });
  };

  const updateDoc = useMutation(api.docs.update).withOptimisticUpdate(
    applyDocUpdateOptimistically,
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(doc.content);
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex max-sm:flex-wrap items-center gap-1.5 px-3 py-2 sm:gap-3 sm:px-4 sm:py-3">
        <input
          value={doc.title}
          onChange={(e) => updateDoc({ id: doc._id, title: e.target.value })}
          className="text-lg font-medium bg-transparent border-none outline-hidden focus:ring-0 p-0 min-w-0 w-auto cursor-text placeholder:text-muted-foreground"
          placeholder="Document title"
          size={Math.max(doc.title.length, 12)}
        />
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <DocPresenceFacepile docId={doc._id} />
          <RelativeDateTime
            at={doc.updatedAt}
            className="text-xs text-muted-foreground whitespace-nowrap"
          />
          <DocModeSwitcher />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Document options"
                className="motion-press hover:scale-[1.01] active:scale-[0.96]"
              >
                <IconSettings size={16} aria-hidden />
                <span className="hidden sm:inline">Options</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  void handleCopy();
                }}
              >
                <CrossfadeIcon
                  show={copied}
                  trueKey="copied"
                  falseKey="copy"
                  className="relative flex size-4 items-center justify-center"
                  whenTrue={<IconCheck size={16} className="text-success" />}
                  whenFalse={<IconCopy size={16} />}
                />
                Copy PRD
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleHistory}>
                <IconHistory size={16} />
                Version History
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Tabs
        value={activeTab}
        onValueChange={handleDocTabChange}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <TabsBar
          className="border-b-0 sm:px-4"
          actions={
            <div className="flex items-center gap-1">
              {activeTab === "content" && (
                <Button
                  shape="rounded"
                  size="sm"
                  variant={sidePanel === "suggestions" ? "secondary" : "ghost"}
                  className="h-7 px-2 max-sm:h-10 max-sm:px-3"
                  onClick={toggleSuggestions}
                >
                  <IconPencilCheck size={14} aria-hidden />
                  <span className="text-xs">Suggestions</span>
                  {suggestionCount > 0 && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      {suggestionCount}
                    </span>
                  )}
                </Button>
              )}
            </div>
          }
        >
          <TabsList>
            <TabsTrigger value="content">Markdown</TabsTrigger>
            <TabsTrigger value="html">HTML</TabsTrigger>
          </TabsList>
        </TabsBar>

        <AnimatePresence mode="wait" initial={false}>
          {activeTab === "content" ? (
            <m.div
              key="content"
              className="mt-3 flex min-h-0 flex-1 flex-col overflow-hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              <TabsContent
                value="content"
                className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                <DocContentTab
                  doc={doc}
                  sidePanel={sidePanel}
                  onCloseSidePanel={() => setSidePanel(null)}
                  onSuggestionCount={setSuggestionCount}
                />
              </TabsContent>
            </m.div>
          ) : (
            <m.div
              key="html"
              className="mt-3 min-h-0 flex-1 overflow-hidden px-3 pb-4 sm:px-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              <TabsContent
                value="html"
                className="mt-0 h-full min-h-0 overflow-hidden"
              >
                {doc.html ? (
                  <HtmlPreviewFrame html={doc.html} title="HTML preview" />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No HTML for this document yet.
                  </p>
                )}
              </TabsContent>
            </m.div>
          )}
        </AnimatePresence>
      </Tabs>
    </div>
  );
}
