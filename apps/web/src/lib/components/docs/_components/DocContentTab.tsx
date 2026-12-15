import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@eva/backend";
import { useQueryState } from "nuqs";
import { docModeParser, type DocMode } from "@/lib/search-params";
import { Spinner, tokenTransition } from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import { FloatingToc } from "../FloatingToc";
import { DocSaveStatus, type DocSaveState } from "./DocSaveStatus";
import { DocHistoryPanel } from "./DocHistoryPanel";
import { DocSuggestionsPanel } from "./DocSuggestionsPanel";
import { DocVersionDiff } from "./DocVersionDiff";
import {
  SuggestChangesKit,
  enableSuggesting,
  disableSuggesting,
  collectSuggestions,
  setContentUntracked,
} from "@/lib/components/editor/suggestChanges";
import type { DocSidePanel } from "./docSidePanel";
import { withMutationToast } from "@/lib/utils/mutationToast";
import { baseDocEditorExtensions, useDocSync } from "../_utils/useDocSync";

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;

const VERSION_IDLE_MS = 15_000;

export function DocContentTab({
  doc,
  sidePanel,
  onCloseSidePanel,
  onSuggestionCount,
}: {
  doc: Doc;
  sidePanel: DocSidePanel;
  onCloseSidePanel: () => void;
  onSuggestionCount: (count: number) => void;
}) {
  "use no memo";
  const [mode] = useQueryState("mode", docModeParser);
  const isPrRecap = doc.kind === "pr-recap";
  const effectiveMode: DocMode = isPrRecap ? "viewing" : mode;
  const touchDraft = useMutation(api.docVersions.touchDraft);
  const saveVersion = useMutation(api.docVersions.saveVersion);

  const currentUserId = useQuery(api.auth.me);
  const userIdRef = useRef<string | null>(null);
  useEffect(() => {
    userIdRef.current = currentUserId ?? null;
  }, [currentUserId]);
  const extensions = [
    ...baseDocEditorExtensions,
    SuggestChangesKit.configure({ getUserId: () => userIdRef.current }),
  ];

  const { sync, isLoading: syncLoading } = useDocSync(doc._id);

  const [selectedVersionId, setSelectedVersionId] =
    useState<Id<"docVersions"> | null>(null);

  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const [tocContent, setTocContent] = useState(doc.content);
  const lastTouchDraftRef = useRef<number>(0);
  const editCountRef = useRef<number>(0);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [docSaveState, setDocSaveState] = useState<DocSaveState>({
    status: "idle",
  });

  const editor = useEditor(
    {
      extensions: sync.extension ? [...extensions, sync.extension] : extensions,
      content: sync.initialContent ?? undefined,
      editable: effectiveMode !== "viewing",
      immediatelyRender: false,
      editorProps: {
        attributes: {
          class:
            "prose prose-sm dark:prose-invert max-w-none min-h-48 px-4 py-3 outline-hidden focus:outline-hidden",
        },
      },
    },
    [sync.extension ? "ready" : "loading"],
  );

  useEffect(() => {
    if (editor) {
      editor.setEditable(effectiveMode !== "viewing");
    }
  }, [editor, effectiveMode]);

  /* eslint-disable no-effect/no-event-handler --
     Reconfigures the TipTap instance, which lives outside React state and is
     only available after it mounts. */
  useEffect(() => {
    if (!editor) return;
    if (isPrRecap) {
      disableSuggesting(editor);
      return;
    }
    if (effectiveMode === "suggesting") enableSuggesting(editor);
    else disableSuggesting(editor);
  }, [editor, effectiveMode, isPrRecap]);
  /* eslint-enable no-effect/no-event-handler */

  const suggestionCount =
    useEditorState({
      editor,
      selector: ({ editor: e }) =>
        e ? collectSuggestions(e.state.doc).length : 0,
    }) ?? 0;
  /* eslint-disable no-effect/no-pass-data-to-parent --
     The count is read off the TipTap document, which this component owns; the
     header that displays it is a sibling, so it has to be pushed up. */
  useEffect(() => {
    onSuggestionCount(suggestionCount);
  }, [suggestionCount, onSuggestionCount]);
  /* eslint-enable no-effect/no-pass-data-to-parent */

  /* eslint-disable no-effect/no-external-store-subscription --
     TipTap emits "update" on its own bus and has no immutable snapshot to hand
     useSyncExternalStore; re-serialising markdown per render would be far
     costlier than mirroring it on change. */
  useEffect(() => {
    if (!editor) return;

    const syncTocContent = () => {
      setTocContent(editor.getMarkdown());
    };

    syncTocContent();
    editor.on("update", syncTocContent);
    return () => {
      editor.off("update", syncTocContent);
    };
  }, [editor]);
  /* eslint-enable no-effect/no-external-store-subscription */

  const runSaveVersion = () => {
    if (!editor) return;
    const editsCovered = editCountRef.current;
    setDocSaveState({ status: "saving" });
    saveVersion({
      docId: doc._id,
      content: editor.getMarkdown(),
      pmContent: JSON.stringify(editor.state.doc.toJSON()),
    })
      .then(() => {
        editCountRef.current = Math.max(
          0,
          editCountRef.current - editsCovered,
        );
        setDocSaveState(
          editCountRef.current > 0
            ? { status: "pending" }
            : { status: "saved", at: Date.now() },
        );
      })
      .catch(() => setDocSaveState({ status: "error" }));
  };

  const saveVersionRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    saveVersionRef.current = runSaveVersion;
  }, [runSaveVersion]);

  useEffect(() => {
    if (!editor) return;

    const handleTransaction = ({
      transaction,
    }: {
      transaction: Transaction;
    }) => {
      if (transaction.getMeta("collab$")) return;
      editCountRef.current += 1;
      setDocSaveState((prev) =>
        prev.status === "pending" ? prev : { status: "pending" },
      );

      const now = Date.now();
      if (now - lastTouchDraftRef.current > 30_000) {
        lastTouchDraftRef.current = now;
        touchDraft({ docId: doc._id });
      }

      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        if (editCountRef.current > 0) saveVersionRef.current();
      }, VERSION_IDLE_MS);
    };

    editor.on("update", handleTransaction);
    return () => {
      editor.off("update", handleTransaction);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [editor, doc._id, touchDraft]);

  const handleRestoreVersion = async (pmContent: string) => {
    if (!editor) return;
    await withMutationToast(
      saveVersion({
        docId: doc._id,
        content: editor.getMarkdown(),
        pmContent: JSON.stringify(editor.state.doc.toJSON()),
      }).then(() => {
        try {
          const json = JSON.parse(pmContent);
          setContentUntracked(editor, json);
        } catch {
        }
        setSelectedVersionId(null);
      }),
      "Version restored",
      "Couldn't restore version",
      "doc-restore-version",
    );
  };

  if (syncLoading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner size="sm" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      <div className="flex max-sm:min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
        {selectedVersionId ? null : (
          <DocSaveStatus state={docSaveState} onRetry={runSaveVersion} />
        )}
        <AnimatePresence mode="wait" initial={false}>
          {selectedVersionId ? (
            <m.div
              key="diff"
              className="scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              <DocVersionDiff
                versionId={selectedVersionId}
                currentContent={doc.content}
                onRestore={handleRestoreVersion}
              />
            </m.div>
          ) : (
            <m.div
              key="live"
              className="flex min-h-0 flex-1 gap-6 overflow-hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tokenTransition.fast}
            >
              {sidePanel === null && tocContent.trim().length > 0 && (
                  <FloatingToc
                    containerRef={contentScrollRef}
                    content={tocContent}
                    className="hidden w-52 shrink-0 border-r border-border py-1 lg:block"
                  />
                )}

              <div
                ref={contentScrollRef}
                className="scrollbar min-h-0 flex-1 overflow-y-auto"
              >
                <EditorContent
                  editor={editor}
                  className="[&_.tiptap]:min-h-48 [&_.tiptap]:outline-hidden max-sm:[&_pre]:overflow-x-auto"
                />
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence mode="wait">
        {sidePanel === "history" ? (
          <m.div
            key="history"
            className="flex h-full min-h-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={tokenTransition.fast}
          >
            <DocHistoryPanel
              docId={doc._id}
              docKind={doc.kind}
              selectedVersionId={selectedVersionId}
              onSelectVersion={(id) => setSelectedVersionId(id)}
              onClose={onCloseSidePanel}
            />
          </m.div>
        ) : sidePanel === "suggestions" && editor ? (
          <m.div
            key="suggestions"
            className="flex h-full min-h-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={tokenTransition.fast}
          >
            <DocSuggestionsPanel
              editor={editor}
              onClose={onCloseSidePanel}
            />
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
