import { api, type Id } from "@eva/backend";
import {
  canMergePr,
  mergeBlocker,
  mergeButtonLabel,
  revertSessionRequest,
  type PrOverview,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconArrowBackUp,
  IconGitMerge,
  IconGitPullRequest,
} from "@tabler/icons-react-native";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction } from "convex/react";
import { useState } from "react";
import { MergePrDialog } from "@/reviews/MergePrDialog";
import { useStartReviewSession } from "@/reviews/useStartReviewSession";
import { useScheme } from "@/ui/theme";

export function PrPrimaryAction({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  if (overview.status === "merged")
    return <RevertAction repoId={repoId} overview={overview} />;
  if (overview.status === "closed")
    return <ReopenAction repoId={repoId} overview={overview} onDone={onDone} />;
  return <MergeAction repoId={repoId} overview={overview} onDone={onDone} />;
}

function MergeAction({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const [confirming, setConfirming] = useState(false);
  const canMerge = canMergePr(overview);
  const blocked = mergeBlocker(overview)?.detail;

  return (
    <>
      <Button
        disabled={!canMerge}
        accessibilityHint={blocked}
        leftIcon={<IconGitMerge size={16} color={theme.primaryForeground} />}
        onPress={() => setConfirming(true)}
      >
        {mergeButtonLabel(overview)}
      </Button>
      <MergePrDialog
        repoId={repoId}
        overview={overview}
        open={confirming}
        onOpenChange={setConfirming}
        onDone={onDone}
      />
    </>
  );
}

function ReopenAction({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const update = useAction(api.github.updatePullRequest);
  const [working, setWorking] = useState(false);
  const reopen = () => {
    setWorking(true);
    update({ repoId, prNumber: overview.number, state: "open" }).then(
      () => {
        setWorking(false);
        onDone();
      },
      (cause: Error) => {
        setWorking(false);
        toast.error(cause.message || "Could not reopen the branch");
      },
    );
  };
  return (
    <Button
      loading={working}
      disabled={working}
      leftIcon={
        <IconGitPullRequest size={16} color={theme.primaryForeground} />
      }
      onPress={reopen}
    >
      Reopen
    </Button>
  );
}

function RevertAction({
  repoId,
  overview,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
}) {
  const theme = EVA_THEME[useScheme()];
  const { start, starting } = useStartReviewSession(repoId);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button
        disabled={starting}
        leftIcon={<IconArrowBackUp size={16} color={theme.primaryForeground} />}
        onPress={() => setConfirming(true)}
      >
        Revert
      </Button>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!starting) setConfirming(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revert this pull request?</DialogTitle>
            <DialogDescription>
              {`A merge cannot be undone through GitHub, so this starts a session on ${overview.baseRef} that writes the revert and opens a pull request for it. Nothing changes until that pull request is merged.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              disabled={starting}
              onPress={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              loading={starting}
              disabled={starting}
              leftIcon={
                <IconArrowBackUp size={16} color={theme.primaryForeground} />
              }
              onPress={() =>
                start(revertSessionRequest(overview), () =>
                  setConfirming(false),
                )
              }
            >
              Start a session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
