import { useRef, useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { patchLoadedQuery } from "@vvedantb/server";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
  Surface,
  Textarea,
  ConfirmSkipHint,
  skipConfirmTitle,
  useRequestConfirm,
  ListEnter,
} from "@vvedantb/ui";
import {
  IconMessage,
  IconPlus,
  IconTrash,
  IconUpload,
} from "@tabler/icons-react";
import {
  chatSourceKindLabel,
  chatSourceRoute,
} from "@/lib/components/sandbox/chatSource";
import { ChatSourceBadge } from "@/lib/components/sandbox/ChatSourceBadge";
import { NewDocumentDialog } from "@/lib/components/docs/NewDocumentDialog";
import { useCreateDoc } from "@/lib/components/docs/useCreateDoc";
import { compactRelativeTime } from "@eva/shared/dates";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";
import {
  RepoSectionGroup,
  RepoSectionGroupAction,
  useRepoGroupPreview,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
import {
  repoBasePaths,
  repoSubPathMatches,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { SidebarListHoverCard } from "@/lib/components/sidebar/SidebarListHoverCard";
import { entityPathSegment } from "@/lib/numId";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface DocsRepoGroupProps {
  repo: RepoWithLogo;
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: () => void;
}

/** One app's documents in the cross-repo Documents sidebar, with `+` to add one. */
export function DocsRepoGroup({
  repo,
  pathname,
  open,
  onOpenChange,
  onNavigate,
}: DocsRepoGroupProps) {
  const navigate = useNavigate();
  const repoId = repo._id;
  const basePath = repoBasePaths(repo)[0];
  const docs = useQuery(
    api.docs.list,
    open ? { repoId, excludeEvaRecaps: true } : "skip",
  );
  const createDoc = useCreateDoc();
  const removeDoc = useMutation(api.docs.remove).withOptimisticUpdate(
    (localStore, args) => {
      patchLoadedQuery(
        localStore,
        api.docs.list,
        { repoId, excludeEvaRecaps: true },
        (cur) => cur.filter((d) => d._id !== args.id),
      );
    },
  );
  const [docToDelete, setDocToDelete] = useState<{
    id: Id<"docs">;
    title: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();
  const [isUploading, setIsUploading] = useState(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [showUploadSection, setShowUploadSection] = useState(false);
  const [pastedPrdContent, setPastedPrdContent] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredDocs = docs
    ? docs.filter((doc) => doc.kind !== "pr-recap")
    : [];

  const finishCreate = (
    created: Awaited<ReturnType<typeof createDoc>>,
  ): boolean => {
    if (!created) return false;
    const segment = entityPathSegment(created);
    if (!segment) return false;
    setIsCreateDialogOpen(false);
    setShowUploadSection(false);
    setPastedPrdContent("");
    void navigate({
      to: toInternalRepoHref(
        `${basePath}/docs/${segment}/${DOC_VIEWER_DEFAULT_TAB}`,
      ),
      search: (prev) => prev,
    });
    if (onNavigate) onNavigate();
    mutationSuccess("Document created", "doc-create");
    return true;
  };

  const handleCreateDoc = async (title: string) =>
    finishCreate(await createDoc({ repoId, title, content: "" }));

  const readFileContent = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
          return;
        }
        reject(new Error("Failed to read file content"));
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsText(file);
    });

  const getTitleFromContent = (content: string): string => {
    const firstLine = content
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0);

    if (!firstLine) return "Uploaded PRD";

    const normalized = firstLine.replace(/^#+\s*/, "");
    return normalized.slice(0, 80) || "Uploaded PRD";
  };

  const createDocFromPrd = async ({
    title,
    prdContent,
  }: {
    title: string;
    prdContent: string;
  }) => {
    setIsUploading(true);
    const created = await createDoc({ repoId, title, content: prdContent });
    setIsUploading(false);
    finishCreate(created);
  };

  const handleUploadSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const title = file.name.replace(/\.[^/.]+$/, "") || "Untitled";
    try {
      const prdContent = await readFileContent(file);
      await createDocFromPrd({ title, prdContent });
    } catch (error) {
      console.error("PRD upload failed", error);
      mutationError(
        "Couldn't read that file. Pick a plain text file.",
        "doc-upload",
      );
    }
  };

  const handlePasteUpload = async () => {
    const content = pastedPrdContent.trim();
    if (!content) return;
    const title = getTitleFromContent(content);
    await createDocFromPrd({
      title,
      prdContent: content,
    });
  };

  const handleDelete = async (
    target: { id: Id<"docs">; title: string } | null = docToDelete,
  ) => {
    if (!target) return;
    const docToDeleteSegment = docs?.find((d) => d._id === target.id);
    const deletePathSegment = docToDeleteSegment
      ? entityPathSegment(docToDeleteSegment)
      : null;
    const isViewing =
      deletePathSegment !== null &&
      repoSubPathMatches(repo, pathname, `/docs/${deletePathSegment}`);
    setIsDeleting(true);
    try {
      await removeDoc({ id: target.id });
      mutationSuccess("Document deleted", "doc-delete");
      setDocToDelete(null);
      if (isViewing) {
        navigate({
          to: toInternalRepoHref(`${basePath}/docs`),
          search: (prev) => prev,
        });
        if (onNavigate) onNavigate();
      }
    } catch {
      mutationError("Couldn't delete document", "doc-delete");
      setIsDeleting(false);
      return;
    }
    setIsDeleting(false);
  };

  const selectedDocId =
    filteredDocs.find((doc) => {
      const segment = entityPathSegment(doc);
      return segment ? repoSubPathMatches(repo, pathname, `/docs/${segment}`) : false;
    })?._id ?? null;
  const { visible: visibleDocs, showMore } = useRepoGroupPreview(
    filteredDocs,
    selectedDocId,
  );

  return (
    <RepoSectionGroup
      repos={[repo]}
      label={repoDisplayLabel(repo)}
      open={open}
      onOpenChange={onOpenChange}
      action={
        <RepoSectionGroupAction
          label={`New document in ${repoDisplayLabel(repo)}`}
          icon={IconPlus}
          onClick={() => setIsCreateDialogOpen(true)}
        />
      }
      dialogs={
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt"
            className="hidden"
            onChange={handleUploadSelect}
          />

          <NewDocumentDialog
            open={isCreateDialogOpen}
            onOpenChange={(open) => {
              setIsCreateDialogOpen(open);
              if (!open) {
                setShowUploadSection(false);
                setPastedPrdContent("");
              }
            }}
            onCreate={handleCreateDoc}
            placeholder="e.g., User Authentication PRD"
            busy={isUploading}
            extra={
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-control border border-border bg-surface-secondary/40 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-surface-secondary/60 hover:text-foreground"
                onClick={() => setShowUploadSection(true)}
              >
                <IconUpload size={14} />
                Upload PRD instead
              </button>
            }
            alternate={
              showUploadSection ? (
                <div className="space-y-4">
                  <Surface density="tight">
                    <p className="text-sm font-medium">Upload a file</p>
                    <p className="mb-3 text-sm text-muted-foreground">
                      Supported formats: .md, .txt
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      {isUploading ? (
                        <Spinner size="sm" />
                      ) : (
                        <IconUpload size={14} />
                      )}
                      Click to upload
                    </Button>
                  </Surface>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Paste PRD content</label>
                    <Textarea
                      value={pastedPrdContent}
                      onChange={(event) => setPastedPrdContent(event.target.value)}
                      placeholder="Paste your PRD here..."
                      rows={8}
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setShowUploadSection(false);
                        setPastedPrdContent("");
                      }}
                      disabled={isUploading}
                    >
                      Back
                    </Button>
                    <Button
                      onClick={handlePasteUpload}
                      disabled={isUploading || pastedPrdContent.trim().length === 0}
                    >
                      {isUploading && <Spinner size="sm" />}
                      Upload from paste
                    </Button>
                  </DialogFooter>
                </div>
              ) : undefined
            }
          />

          <Dialog
            open={!!docToDelete}
            onOpenChange={(v) => {
              if (!v) setDocToDelete(null);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete Document</DialogTitle>
              </DialogHeader>
              <p className="text-muted-foreground">
                Are you sure you want to delete{" "}
                <strong>{docToDelete?.title}</strong>?
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                This action cannot be undone. The document will be permanently
                deleted.
              </p>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDocToDelete(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => void handleDelete()}
                  disabled={isDeleting}
                >
                  {isDeleting && <Spinner size="sm" />}
                  Delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      }
    >
      <div className="flex-1">
        {docs === undefined ? (
          <div className="flex items-center justify-center py-3">
            <Spinner size="sm" />
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="px-2.5 py-3 text-center">
            <p className="text-xs font-medium text-foreground">
              No documents yet
            </p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              Press + to create one.
            </p>
          </div>
        ) : (
          <SharedLayoutNav layoutId={`docs-nav-${repoId}`} className="space-y-1">
            {visibleDocs.map((doc, index) => {
              const segment = entityPathSegment(doc);
              if (!segment) return null;
              const href = `${basePath}/docs/${segment}/${DOC_VIEWER_DEFAULT_TAB}`;
              const isSelected = repoSubPathMatches(
                repo,
                pathname,
                `/docs/${segment}`,
              );
              return (
                <ListEnter key={doc._id} index={index} fast>
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      <SharedLayoutNavSurface
                        itemId={doc._id}
                        isActive={isSelected}
                        className="group"
                      >
                        <SidebarListHoverCard
                          title={doc.title}
                          preview={doc.contentPreview}
                          createdAt={doc.createdAt}
                          userId={doc.createdBy}
                        >
                          <Link
                            to={href}
                            search={(prev) => prev}
                            onClick={onNavigate}
                            className={sidebarNavLinkClass(isSelected)}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">
                                {doc.title}
                              </span>
                              {doc.source ? (
                                <span className="mt-0.5 flex">
                                  <ChatSourceBadge source={doc.source} />
                                </span>
                              ) : null}
                            </span>
                            <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                              {compactRelativeTime(doc.updatedAt)}
                            </span>
                          </Link>
                        </SidebarListHoverCard>
                      </SharedLayoutNavSurface>
                    </ContextMenuTrigger>
                    <ContextMenuContent onClick={(e) => e.stopPropagation()}>
                      {doc.source &&
                      chatSourceRoute(doc.source, "documents") ? (
                        <ContextMenuItem
                          onClick={() => {
                            if (!doc.source) return;
                            const route = chatSourceRoute(
                              doc.source,
                              "documents",
                            );
                            if (!route) return;
                            void navigate({
                              to: route.to,
                              params: route.params,
                            });
                            if (onNavigate) onNavigate();
                          }}
                        >
                          <IconMessage size={16} />
                          Open{" "}
                          {chatSourceKindLabel(doc.source.kind).toLowerCase()}
                        </ContextMenuItem>
                      ) : null}
                      {doc.kind !== "pr-recap" ? (
                        <ContextMenuItem
                          className="text-destructive"
                          title={skipConfirmTitle("Delete")}
                          onClick={() => {
                            const target = { id: doc._id, title: doc.title };
                            requestConfirm(
                              () => setDocToDelete(target),
                              () => {
                                void handleDelete(target);
                              },
                            );
                          }}
                        >
                          <IconTrash size={16} />
                          Delete
                          <ConfirmSkipHint />
                        </ContextMenuItem>
                      ) : null}
                    </ContextMenuContent>
                  </ContextMenu>
                </ListEnter>
              );
            })}
            {showMore}
          </SharedLayoutNav>
        )}
      </div>

    </RepoSectionGroup>
  );
}
