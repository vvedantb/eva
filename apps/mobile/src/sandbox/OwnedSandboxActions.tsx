import { api, type Id } from "@eva/backend";
import {
  MID_TURN_SLEEP_HINT,
  SLEEP_EVA_LABEL,
  WAKE_EVA_LABEL,
  WAKE_EVA_RETRY_LABEL,
} from "@eva/shared";
import { IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react-native";
import { SheetRow, MenuDivider } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { useSessionSandbox } from "@/chat/SandboxControl";
import { useOwnerPrRow } from "@/reviews/PullRequestsSheet";

type Owner = { kind: "project"; projectId: Id<"projects"> };
type Project = NonNullable<FunctionReturnType<typeof api.projects.get>>;

function useOwnedSandbox(owner: Owner | null) {
  const owned = useQuery(api.sessions.getOwnedWithSeed, owner ? { owner } : "skip")
    ?.session;
  const sandbox = useSessionSandbox(owned?.sessionId);
  const ensureOwned = useMutation(api.sessions.ensureOwned);
  const startSandbox = useMutation(api.sessions.startSandbox);
  const [waking, setWaking] = useState(false);
  return {
    isActive: sandbox.isActive,
    isToggling: sandbox.isToggling || waking,
    hasStartError: sandbox.startError !== undefined,
    wake: async () => {
      if (owned) {
        sandbox.toggle("start");
        return;
      }
      if (!owner) return;
      setWaking(true);
      try {
        const { sessionId } = await ensureOwned({ owner });
        await startSandbox({ sessionId });
      } catch {
        toast.error("Couldn't start sandbox");
      }
      setWaking(false);
    },
    sleep: () => sandbox.toggle("stop"),
  };
}

function SandboxRows({
  sandbox,
  canWake,
  agentActive,
  close,
}: {
  sandbox: ReturnType<typeof useOwnedSandbox>;
  canWake: boolean;
  agentActive: boolean;
  close: () => void;
}) {
  return (
    <>
      {sandbox.isActive ? (
        <SheetRow
          icon={IconPlayerStop}
          title={SLEEP_EVA_LABEL}
          disabled={sandbox.isToggling}
          onPress={() => {
            close();
            if (agentActive) toast(MID_TURN_SLEEP_HINT);
            else sandbox.sleep();
          }}
        />
      ) : canWake ? (
        <SheetRow
          icon={IconPlayerPlay}
          title={sandbox.hasStartError ? WAKE_EVA_RETRY_LABEL : WAKE_EVA_LABEL}
          disabled={sandbox.isToggling}
          onPress={() => {
            close();
            void sandbox.wake();
          }}
        />
      ) : null}
    </>
  );
}

/**
 * The web project page's sandbox actions (`ProjectDetailHeaderActions`) as
 * rows for its "…" sheet: Wake or Sleep Eva, then View PR. The coordinator
 * is read-only, so it has no Commit & push, Create PR or Resolve Conflicts;
 * a project has no closed state, so it can always wake.
 */
export function useProjectGitActions(project: Project | null | undefined) {
  const owner: Owner | null = project ? { kind: "project", projectId: project._id } : null;
  const sandbox = useOwnedSandbox(owner);
  const prRow = useOwnerPrRow(owner ?? undefined, project?.prUrl, project?.repoId);
  const rows = (close: () => void) =>
    project ? (
      <>
        <SandboxRows sandbox={sandbox} canWake agentActive={false} close={close} />
        {prRow.row(close)}
        <MenuDivider />
      </>
    ) : null;
  return { rows, dialogs: prRow.sheet };
}
