import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { Link } from "@tanstack/react-router";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
  skipConfirmTitle,
  useRequestConfirm,
  ListEnter,
} from "@vvedantb/ui";
import { MarqueeOnHover } from "@/lib/components/MarqueeOnHover";
import { IconAlertTriangle, IconFileText } from "@tabler/icons-react";
import { compactRelativeTime } from "@eva/shared/dates";
import { useQueryState } from "nuqs";
import { branchParser } from "@/lib/search-params";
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
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { SidebarListHoverCard } from "@/lib/components/sidebar/SidebarListHoverCard";
import { entityPathSegment } from "@/lib/numId";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

interface TestingArenaRepoGroupProps {
  repo: RepoWithLogo;
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: () => void;
}

export function TestingArenaRepoGroup({
  repo,
  pathname,
  open,
  onOpenChange,
  onNavigate,
}: TestingArenaRepoGroupProps) {
  const repoId = repo._id;
  const basePath = repoBasePaths(repo)[0];
  const [showTestAllModal, setShowTestAllModal] = useState(false);
  const docs = useQuery(
    api.docs.list,
    open || showTestAllModal ? { repoId } : "skip",
  );
  const startEvaluation = useMutation(api.evaluationWorkflow.startEvaluation);

  const [branch] = useQueryState("branch", branchParser);
  const { request: requestConfirm } = useRequestConfirm();
  const [isTestingAll, setIsTestingAll] = useState(false);

  const testableDocs = (docs ?? []).filter((d) => d.hasContent);

  const handleTestAll = async () => {
    setShowTestAllModal(false);
    if (testableDocs.length === 0) return;
    setIsTestingAll(true);
    try {
      await Promise.allSettled(
        testableDocs.map((doc) =>
          startEvaluation({
            docId: doc._id,
            repoId,
            branchName: branch !== "main" ? branch : undefined,
          }),
        ),
      );
      mutationSuccess("Tests started", "testing-arena-run-all");
    } catch {
      mutationError("Couldn't start tests", "testing-arena-run-all");
      setIsTestingAll(false);
      return;
    }
    setIsTestingAll(false);
  };

  const dialog = (
    <Dialog
      open={showTestAllModal}
      onOpenChange={(v) => {
        if (!v) setShowTestAllModal(false);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Test all documents</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground">
          Run a code evaluation for each of the {testableDocs.length} document
          {testableDocs.length === 1 ? "" : "s"} with content?
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Each runs against your codebase sequentially. Empty documents are
          skipped.
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setShowTestAllModal(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleTestAll}
            disabled={isTestingAll || testableDocs.length === 0}
          >
            {isTestingAll ? <Spinner size="sm" /> : "Run all tests"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const selectedDocId =
    (docs ?? []).find((doc) => {
      const segment = entityPathSegment(doc);
      return segment ? repoSubPathMatches(repo, pathname, `/testing-arena/${segment}`) : false;
    })?._id ?? null;
  const { visible: visibleDocs, showMore } = useRepoGroupPreview(
    (docs ?? []),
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
          label={skipConfirmTitle(
            `Test all documents in ${repoDisplayLabel(repo)}`,
          )}
          icon={IconAlertTriangle}
          className="text-warning"
          onClick={() =>
            requestConfirm(
              () => setShowTestAllModal(true),
              () => {
                if (docs === undefined) setShowTestAllModal(true);
                else void handleTestAll();
              },
            )
          }
        />
      }
      dialogs={dialog}
    >
      <div className="flex-1">
        {docs === undefined ? (
          <div className="flex items-center justify-center py-3">
            <Spinner size="sm" />
          </div>
        ) : docs.length === 0 ? (
          <div className="px-2.5 py-3 text-center">
            <p className="text-xs font-medium text-foreground">
              No documents yet
            </p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              Create docs to test against.
            </p>
          </div>
        ) : (
          <SharedLayoutNav layoutId={`testing-arena-nav-${repoId}`} className="space-y-1">
            {visibleDocs.map((doc, index) => {
              const segment = entityPathSegment(doc);
              if (!segment) return null;
              const href = `${basePath}/testing-arena/${segment}`;
              const isSelected = repoSubPathMatches(
                repo,
                pathname,
                `/testing-arena/${segment}`,
              );
              return (
                <ListEnter key={doc._id} index={index} fast>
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
                        onClick={onNavigate}
                        className={sidebarNavLinkClass(isSelected)}
                      >
                        <span className={SESSIONS_LEADING_SLOT}>
                          <IconFileText
                            size={16}
                            className={
                              isSelected
                                ? "text-sidebar-primary"
                                : "text-muted-foreground"
                            }
                          />
                        </span>
                        <MarqueeOnHover className="min-w-0 flex-1">
                          {doc.title}
                        </MarqueeOnHover>
                        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
                          {compactRelativeTime(doc.updatedAt)}
                        </span>
                      </Link>
                    </SidebarListHoverCard>
                  </SharedLayoutNavSurface>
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
