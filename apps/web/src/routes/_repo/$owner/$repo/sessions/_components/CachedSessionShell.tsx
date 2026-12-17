import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useDeferredValue, useEffect, useState } from "react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";
import { RepoProvider, RepoGate, useRepo } from "@/lib/contexts/RepoContext";
import { EntityNumIdGate } from "@/lib/components/EntityNumIdGate";
import { useSessionByNumId } from "@/lib/useResolveByNumId";
import { SessionDetailClient } from "../SessionDetailClient";
import { useSessionRouteSandboxTab } from "../_utils/useSessionRouteSandboxTab";
import { SessionTaskPage } from "./SessionTaskPage";
import { workspaceRootPath } from "@eva/shared";
import {
  SESSION_TASK_SEGMENT,
  sessionTaskId,
} from "@eva/shared/quickTaskSessionPage";
import type { SandboxSurface } from "@/lib/components/sandbox/SandboxSurfaceTabs";
import { HiddenSandboxTabRedirect } from "@/lib/components/sandbox/HiddenSandboxTabRedirect";
import {
  useIsHiddenSandboxTab,
} from "@/lib/hooks/simpleViewHidden";

interface CachedSessionShellProps {
  numId: string;
  owner: string;
  repoParam: string;
  isActiveRoute: boolean;
}

/**
 * One kept-alive session detail tree. While `isActiveRoute` is false the shell
 * keeps its DOM and state (parent uses a hidden `<Activity>`, so its effects
 * are torn down) and freezes its sandbox tab and chat
 * tab so the active session's URL does not rewrite sibling caches. Each shell
 * carries its own passive RepoProvider so shells from other apps stay
 * resolvable.
 */
export function CachedSessionShell({
  numId,
  owner,
  repoParam,
  isActiveRoute,
}: CachedSessionShellProps) {
  return (
    <RepoProvider owner={owner} repoParam={repoParam} passive>
      <RepoGate>
        <CachedSessionShellInner
          numId={numId}
          owner={owner}
          repoParam={repoParam}
          isActiveRoute={isActiveRoute}
        />
      </RepoGate>
    </RepoProvider>
  );
}

function CachedSessionShellInner({
  numId,
  owner,
  repoParam,
  isActiveRoute,
}: CachedSessionShellProps) {
  const navigate = useNavigate();
  const { basePath, repoId } = useRepo();
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const isHiddenTab = useIsHiddenSandboxTab();
  const session = useSessionByNumId(numId, repoId);
  const urlSandboxTab = useSessionRouteSandboxTab();
  const deferredActive = useDeferredValue(isActiveRoute);
  const isTreeActive = isActiveRoute || deferredActive;
  const [sandboxTab, setSandboxTab] = useState(urlSandboxTab);

  /* eslint-disable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change --
     Cached shells stay mounted while hidden: only the one on the live route may
     follow the URL, so this cannot just mirror the prop during render. */
  useEffect(() => {
    if (!isActiveRoute) return;
    setSandboxTab(urlSandboxTab);
  }, [isActiveRoute, urlSandboxTab]);
  /* eslint-enable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change */

  const sessionParams = { owner, repo: repoParam, numId };

  const openFile = (path: string) => {
    if (isHiddenTab("files")) return;
    const filesRoot = workspaceRootPath(path) ?? undefined;
    void navigate({
      to: "/$owner/$repo/sessions/$numId/$sandboxTab",
      params: { ...sessionParams, sandboxTab: "files" },
      search: (prev) => ({ ...prev, file: path, filesRoot }),
    });
  };

  const openDiffs = (repoRelativePath?: string) => {
    if (simpleSandboxTabs) return;
    void navigate({
      to: "/$owner/$repo/sessions/$numId/review/diffs/$diffView",
      params: { ...sessionParams, diffView: "unified" },
      search: (prev) => ({
        ...prev,
        ...(repoRelativePath ? { diffFile: repoRelativePath } : {}),
      }),
    });
  };

  const openDocument = (docId: string) => {
    void navigate({
      to: "/$owner/$repo/sessions/$numId/$sandboxTab",
      params: { ...sessionParams, sandboxTab: "documents" },
      search: (prev) => ({ ...prev, panelItem: docId }),
    });
  };

  const openThread = (rootId: string) => {
    void navigate({
      to: "/$owner/$repo/sessions/$numId/$sandboxTab",
      params: { ...sessionParams, sandboxTab: "replies" },
      search: (prev) => ({ ...prev, thread: rootId }),
    });
  };

  const onSurfaceChange = (surface: SandboxSurface) => {
    void navigate({
      to: "/$owner/$repo/sessions/$numId/$sandboxTab",
      params: {
        ...sessionParams,
        sandboxTab: surface === "main" ? SESSION_TASK_SEGMENT : "preview",
      },
      search: true,
    });
  };

  const onSandboxTabChange = (next: string) => {
    if (next === "review") {
      void navigate({
        to: "/$owner/$repo/sessions/$numId/review/diffs/$diffView",
        params: { ...sessionParams, diffView: "unified" },
        search: true,
      });
      return;
    }
    void navigate({
      to: "/$owner/$repo/sessions/$numId/$sandboxTab",
      params: { ...sessionParams, sandboxTab: next },
      search: true,
    });
  };

  return (
    <>
      {isActiveRoute &&
      sandboxTab !== undefined &&
      sandboxTab !== SESSION_TASK_SEGMENT ? (
        <HiddenSandboxTabRedirect
          activeTab={sandboxTab}
          to="/$owner/$repo/sessions/$numId/$sandboxTab"
          params={{ owner, repo: repoParam, numId }}
        />
      ) : null}
      <EntityNumIdGate
        resolve={isActiveRoute ? session : { ...session, redirectTo: null }}
        entityLabel="session"
        backTo={`${basePath}/sessions`}
      >
        {(sessionDoc) => {
          const redirect = (
            <OwnedSessionRedirect
              sessionId={sessionDoc._id}
              active={isActiveRoute}
            />
          );
          const taskId = sessionTaskId(sessionDoc.owner);
          if (taskId === undefined) return redirect;
          return (
            <SessionTaskPage
              session={sessionDoc}
              taskId={taskId}
              params={sessionParams}
              routeTab={sandboxTab}
              isActiveRoute={isActiveRoute}
              onSurfaceChange={onSurfaceChange}
              sandbox={(header) => (
                <SessionDetailClient
                  header={header}
                  sessionId={sessionDoc._id}
                  activeSandboxTab={sandboxTab ?? "preview"}
                  onSandboxTabChange={onSandboxTabChange}
                  onOpenFile={openFile}
                  onOpenDocument={openDocument}
                  onOpenThread={openThread}
                  onViewDiff={simpleSandboxTabs ? undefined : openDiffs}
                  isRouteActive={isTreeActive}
                />
              )}
            />
          );
        }}
      </EntityNumIdGate>
    </>
  );
}

/**
 * A session that belongs to a project (a project task's or the coordinator's)
 * opens where its work lives now. Every other session opens `SessionTaskPage`.
 */
function OwnedSessionRedirect({
  sessionId,
  active,
}: {
  sessionId: Id<"sessions">;
  active: boolean;
}) {
  const href = useQuery(api.sessions.ownerPageHref, { sessionId });
  // A hidden cached shell must not navigate: only the live route may.
  if (!active) return null;
  if (href === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  if (href === null || !isInternalAppHref(href)) {
    return <EntityNotFound entityLabel="session" />;
  }
  return <Navigate {...hrefToNavigateOptions(href)} replace />;
}
