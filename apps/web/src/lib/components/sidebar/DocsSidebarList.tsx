import { useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import { isListedDoc } from "@eva/shared/docList";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ListEnter,
  Spinner,
  useRequestConfirm,
} from "@vvedantb/ui";
import { AppLogo } from "@/lib/components/AppLogo";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import { ChatSourceBadge } from "@/lib/components/sandbox/ChatSourceBadge";
import {
  repoBasePaths,
  repoSubPathMatches,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import {
  type DocsSection,
  useShowChatDocs,
} from "@/lib/components/sidebar/_components/DocsSidebarOptionsMenu";
import { DocMenuItems } from "@/lib/components/sidebar/_components/DocMenuItems";
import { RenameDialog } from "@/lib/components/RenameDialog";
import { SidebarListHoverCard } from "@/lib/components/sidebar/SidebarListHoverCard";
import { entityPathSegment } from "@/lib/numId";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";
import { mutationError } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

type DocRow = FunctionReturnType<typeof api.docs.list>[number];
type DocWithApp = { doc: DocRow; repo: RepoWithLogo; segment: string };
type DeleteTarget = { id: Id<"docs">; title: string; repo: RepoWithLogo; segment: string };

interface DocsSidebarListProps {
  section: DocsSection;
  repos: RepoWithLogo[];
  pathname: string;
  onNavigate?: () => void;
}

function docHref({ repo, segment }: DocWithApp, section: DocsSection): string {
  const base = `${repoBasePaths(repo)[0]}/${section}/${segment}`;
  return section === "documents" ? `${base}/${DOC_VIEWER_DEFAULT_TAB}` : base;
}

/**
 * Every app's documents in one list, most recently updated first, each row
 * led by its app's logo. Chat documents show only when the section's "Show
 * chat documents" option is on. Documents lists only `isListedDoc` rows and adds a context menu;
 * Testing Arena links each row to its test page.
 */
export function DocsSidebarList({
  section,
  repos,
  pathname,
  onNavigate,
}: DocsSidebarListProps) {
  const docs = usePerAppRows<DocRow>(
    section === "documents" ? api.docs.listDocuments : api.docs.list,
    section === "documents" ? "documents" : "docs",
    repos.map((repo) => repo._id),
  );
  const [showChatDocs] = useShowChatDocs(section);
  if (docs === undefined) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }

  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const seen = new Set<string>();
  const rows = docs
    .filter((doc) => section !== "documents" || isListedDoc(doc))
    .filter((doc) => showChatDocs || !doc.source)
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((doc): DocWithApp[] => {
      const repo = repoById.get(doc.repoId);
      const segment = entityPathSegment(doc);
      if (!repo || !segment || seen.has(doc._id)) return [];
      seen.add(doc._id);
      return [{ doc, repo, segment }];
    });

  if (rows.length === 0) {
    return (
      <div className="px-2.5 py-8 text-center">
        <p className="text-xs font-medium text-foreground">No documents yet</p>
        {section === "testing-arena" ? (
          <p className="mt-0.5 text-2xs text-muted-foreground">
            Create docs to test against.
          </p>
        ) : null}
      </div>
    );
  }

  return section === "documents" ? (
    <DocumentRows rows={rows} pathname={pathname} onNavigate={onNavigate} />
  ) : (
    <SharedLayoutNav layoutId="testing-arena-nav" className="space-y-0.5">
      {rows.map((row, index) => (
        <ListEnter key={row.doc._id} index={index} fast>
          <DocRowLink
            row={row}
            section="testing-arena"
            pathname={pathname}
            onNavigate={onNavigate}
          />
        </ListEnter>
      ))}
    </SharedLayoutNav>
  );
}

function DocRowLink({
  row,
  section,
  pathname,
  onNavigate,
}: {
  row: DocWithApp;
  section: DocsSection;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { doc, repo, segment } = row;
  const isSelected = repoSubPathMatches(repo, pathname, `/${section}/${segment}`);
  return (
    <SharedLayoutNavSurface itemId={doc._id} isActive={isSelected} className="group">
      <SidebarListHoverCard
        title={doc.title}
        preview={doc.contentPreview}
        createdAt={doc.createdAt}
        updatedAt={doc.updatedAt}
        userId={doc.createdBy}
      >
        <Link
          to={docHref(row, section)}
          search={(prev) => prev}
          onClick={onNavigate}
          className={sidebarNavLinkClass(isSelected)}
        >
          <span className={SESSIONS_LEADING_SLOT} title={repoDisplayLabel(repo)}>
            <AppLogo repo={repo} size={14} />
          </span>
          <span className="min-w-0 flex-1">
            <MarqueeOnHover className="block min-w-0">{doc.title}</MarqueeOnHover>
            {section === "documents" && doc.source ? (
              <span className="mt-0.5 flex">
                <ChatSourceBadge source={doc.source} />
              </span>
            ) : null}
          </span>
        </Link>
      </SidebarListHoverCard>
    </SharedLayoutNavSurface>
  );
}

function DocumentRows({
  rows,
  pathname,
  onNavigate,
}: {
  rows: DocWithApp[];
  pathname: string;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const { request: requestConfirm } = useRequestConfirm();
  const router = useRouter();
  const [docToDelete, setDocToDelete] = useState<DeleteTarget | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [docToRename, setDocToRename] = useState<DocRow | null>(null);
  const updateDoc = useMutation(api.docs.update);
  const removeDoc = useMutation(api.docs.remove).withOptimisticUpdate(
    (localStore, args) => {
      for (const { args: queryArgs, value } of localStore.getAllQueries(
        api.docs.listDocuments,
      )) {
        if (value === undefined) continue;
        localStore.setQuery(
          api.docs.listDocuments,
          queryArgs,
          value.filter((doc) => doc._id !== args.id),
        );
      }
    },
  );

  const handleDelete = async (target: DeleteTarget) => {
    setIsDeleting(true);
    try {
      await removeDoc({ id: target.id });
    } catch {
      mutationError("Couldn't delete document", "doc-delete");
      setIsDeleting(false);
      return;
    }
    setIsDeleting(false);
    setDocToDelete(null);
    const isViewing = repoSubPathMatches(
      target.repo,
      router.state.location.pathname,
      `/documents/${target.segment}`,
    );
    if (isViewing) {
      void navigate({
        to: toInternalRepoHref(`${repoBasePaths(target.repo)[0]}/documents`),
        search: (prev) => prev,
      });
      if (onNavigate) onNavigate();
    }
  };

  return (
    <>
      <SharedLayoutNav layoutId="docs-nav" className="space-y-0.5">
        {rows.map((row, index) => {
          const { doc } = row;
          return (
            <ListEnter key={doc._id} index={index} fast>
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <div>
                    <DocRowLink
                      row={row}
                      section="documents"
                      pathname={pathname}
                      onNavigate={onNavigate}
                    />
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent onClick={(e) => e.stopPropagation()}>
                  <DocMenuItems
                    doc={doc}
                    href={docHref(row, "documents")}
                    onNavigate={onNavigate}
                    onRenameRequest={() => setDocToRename(doc)}
                    onDeleteRequest={() => {
                      const target = {
                        id: doc._id,
                        title: doc.title,
                        repo: row.repo,
                        segment: row.segment,
                      };
                      requestConfirm(
                        () => setDocToDelete(target),
                        () => {
                          void handleDelete(target);
                        },
                      );
                    }}
                  />
                </ContextMenuContent>
              </ContextMenu>
            </ListEnter>
          );
        })}
      </SharedLayoutNav>

      <RenameDialog
        noun="document"
        title={docToRename?.title ?? ""}
        open={docToRename !== null}
        onClose={() => setDocToRename(null)}
        onSave={async (title) =>
          docToRename ? updateDoc({ id: docToRename._id, title }) : null
        }
      />

      <Dialog
        open={docToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDocToDelete(null);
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
            <Button
              variant="ghost"
              onClick={() => setDocToDelete(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (docToDelete) void handleDelete(docToDelete);
              }}
              disabled={isDeleting}
            >
              {isDeleting && <Spinner size="sm" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
