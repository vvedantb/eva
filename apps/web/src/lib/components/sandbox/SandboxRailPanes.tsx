import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import type { ReactNode } from "react";
import type { ProjectDocumentsContext } from "@/lib/components/docs/SessionDocumentsPanel";
import {
  LazySessionArtifactsPanel,
  LazySessionDocumentsPanel,
} from "./lazySandboxPanes";
import type { ChatSourceArg } from "./chatSource";
import type { ChatEntityRef } from "@/lib/components/chat/sandboxChatSurface";
import {
  useIsHiddenSandboxTab,
} from "@/lib/hooks/simpleViewHidden";
import { KeepAlivePane } from "./KeepAlivePane";
import { SandboxAgentsPanel } from "./SandboxAgentsPanel";
import type { SubagentView } from "./agentActivity";

const STACK_PANE = "flex h-full min-h-0 flex-col overflow-hidden";

/**
 * The Artifacts, Documents, Files and Agents tabs every sandbox rail shares.
 * Each mounts on first visit and then hides in `<Activity>` (`KeepAlivePane`).
 */
export function SandboxRailPanes({
  activeTab,
  artifactSource,
  projectDocuments,
  files,
  agents,
}: {
  activeTab: string;
  artifactSource: ChatSourceArg;
  projectDocuments?: ProjectDocumentsContext;
  files?: ReactNode;
  agents: {
    entity: ChatEntityRef | undefined;
    list: SubagentView[];
    isReadOnly: boolean;
  };
}) {
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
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
      <KeepAlivePane
        active={!simpleSandboxTabs && activeTab === "agents"}
        className="h-full min-h-0"
      >
        <SandboxAgentsPanel
          entity={agents.entity}
          agents={agents.list}
          isReadOnly={agents.isReadOnly}
        />
      </KeepAlivePane>
    </>
  );
}
