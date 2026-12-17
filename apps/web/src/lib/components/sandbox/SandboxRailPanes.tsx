import type { ReactNode } from "react";
import type { ProjectDocumentsContext } from "@/lib/components/docs/SessionDocumentsPanel";
import {
  LazySessionArtifactsPanel,
  LazySessionDocumentsPanel,
} from "./lazySandboxPanes";
import type { ChatSourceArg } from "./chatSource";
import { useIsHiddenSandboxTab } from "@/lib/hooks/simpleViewHidden";
import { KeepAlivePane } from "./KeepAlivePane";

const STACK_PANE = "flex h-full min-h-0 flex-col overflow-hidden";

/**
 * The Artifacts, Documents and Files tabs every sandbox rail shares.
 * Each mounts on first visit and then hides in `<Activity>` (`KeepAlivePane`).
 */
export function SandboxRailPanes({
  activeTab,
  artifactSource,
  projectDocuments,
  files,
}: {
  activeTab: string;
  artifactSource: ChatSourceArg;
  projectDocuments?: ProjectDocumentsContext;
  files?: ReactNode;
}) {
  const isHiddenTab = useIsHiddenSandboxTab();
  return (
    <>
      <KeepAlivePane active={activeTab === "artifacts"} className={STACK_PANE}>
        <LazySessionArtifactsPanel source={artifactSource} />
      </KeepAlivePane>
      <KeepAlivePane active={activeTab === "documents"} className={STACK_PANE}>
        <LazySessionDocumentsPanel
          source={artifactSource}
          project={projectDocuments}
        />
      </KeepAlivePane>
      {files ? (
        <KeepAlivePane
          active={!isHiddenTab("files") && activeTab === "files"}
          className="h-full min-h-0"
        >
          {files}
        </KeepAlivePane>
      ) : null}
    </>
  );
}
