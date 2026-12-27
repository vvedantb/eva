import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useDeferredValue, useEffect, useState } from "react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { Spinner } from "@vvedantb/ui";
import { isInternalAppHref } from "@eva/shared/safeUrl";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import { RepoProvider, RepoGate, useRepo } from "@/lib/contexts/RepoContext";
import { EntityNumIdGate } from "@/lib/components/EntityNumIdGate";
import { useSessionByNumId } from "@/lib/useResolveByNumId";
import { SessionDetailClient } from "../SessionDetailClient";
import { useSessionRouteSandboxTab } from "../_utils/useSessionRouteSandboxTab";
import { HeaderActionsSlotProvider } from "@/lib/components/HeaderActionsSlot";
import { SessionPageHeader } from "./SessionPageHeader";
import { ownerPageTabHref, workspaceRootPath } from "@eva/shared";
import {
  SESSION_PROPERTIES_TAB,
  isStandaloneWorkSession,
  sessionAwaitsStart,
} from "@eva/shared/quickTaskSessionPage";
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

  /* eslint-disable no-effect/no-event-handler, no-effect/no-adjust-state-on-prop-change */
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
      sandboxTab !== undefined ? (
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
              tab={
                urlSandboxTab === SESSION_PROPERTIES_TAB
                  ? undefined
                  : urlSandboxTab
              }
              active={isActiveRoute}
            />
          );
          if (!isStandaloneWorkSession(sessionDoc)) return redirect;
          if (sandboxTab === undefined) {
            return isActiveRoute ? (
              <Navigate
                to="/$owner/$repo/sessions/$numId/$sandboxTab"
                params={{
                  ...sessionParams,
                  sandboxTab:
                    sessionAwaitsStart(sessionDoc) ||
                    sessionDoc.controlsComputer === true
                      ? SESSION_PROPERTIES_TAB
                      : "preview",
                }}
                search={true}
                replace
              />
            ) : null;
          }
          return (
            <HeaderActionsSlotProvider>
              <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
                <SessionDetailClient
                  header={<SessionPageHeader session={sessionDoc} />}
                  sessionId={sessionDoc._id}
                  activeSandboxTab={sandboxTab}
                  onSandboxTabChange={onSandboxTabChange}
                  onOpenFile={openFile}
                  onOpenDocument={openDocument}
                  onOpenThread={openThread}
                  onViewDiff={simpleSandboxTabs ? undefined : openDiffs}
                  isRouteActive={isTreeActive}
                />
              </div>
            </HeaderActionsSlotProvider>
          );
        }}
      </EntityNumIdGate>
    </>
  );
}

function OwnedSessionRedirect({
  sessionId,
  tab,
  active,
}: {
  sessionId: Id<"sessions">;
  tab: string | undefined;
  active: boolean;
}) {
  const href = useQuery(api.sessions.ownerPageHref, { sessionId });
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
  return (
    <Navigate to={toInternalRepoHref(ownerPageTabHref(href, tab))} search replace />
  );
}
