import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAction, useMutation as useConvexMutation } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  Button,
  ButtonGroup,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  CrossfadeIcon,
  Spinner,
  toast,
  ConfirmSkipHint,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import {
  IconArrowBackUp,
  IconChevronDown,
  IconGitMerge,
  IconGitPullRequest,
} from "@tabler/icons-react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import {
  MERGE_METHODS,
  canMergePr,
  mergeBlocker,
  mergeButtonLabel,
  revertSessionRequest,
  readableServerError,
} from "@eva/shared";
import type { PrOverview } from "./prOverviewMeta";
import { useMergePr } from "./useMergePr";

export function PrPrimaryAction({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  if (overview.status === "merged") {
    return <RevertAction overview={overview} />;
  }
  if (overview.status === "closed") {
    return <ReopenAction repoId={repoId} overview={overview} onDone={onDone} />;
  }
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
  const { method, setMethod, methodLabel, merging, requestMerge, dialog } =
    useMergePr({ repoId, overview, onDone });

  const canMerge = canMergePr(overview);
  const blocked = mergeBlocker(overview)?.detail ?? null;
  const buttonLabel = mergeButtonLabel(overview);

  return (
    <>
      <ButtonGroup>
        <Button
          shape="rounded"
          size="xs"
          disabled={!canMerge || merging}
          onClick={requestMerge}
          title={blocked ?? skipConfirmTitle(methodLabel)}
        >
          <IconGitMerge size={14} aria-hidden />
          {buttonLabel}
          <ConfirmSkipHint />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              shape="rounded"
              size="xs"
              disabled={!canMerge || merging}
              className="px-1.5"
              aria-label="Choose a merge method"
            >
              <IconChevronDown size={14} aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {MERGE_METHODS.map((entry) => (
              <DropdownMenuItem
                key={entry.value}
                onSelect={() => setMethod(entry.value)}
              >
                {entry.label}
                {entry.value === method ? (
                  <span className="ml-auto text-xs text-muted-foreground">
                    selected
                  </span>
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>

      {dialog}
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
  const update = useAction(api.github.updatePullRequest);
  const [working, setWorking] = useState(false);

  const reopen = async () => {
    setWorking(true);
    try {
      await update({ repoId, prNumber: overview.number, state: "open" });
      onDone();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? readableServerError(error, "Could not reopen the branch")
          : "Could not reopen the branch",
      );
    }
    setWorking(false);
  };

  return (
    <Button size="xs" disabled={working} onClick={() => void reopen()}>
      <CrossfadeIcon
        show={working}
        trueKey="loading"
        falseKey="idle"
        variant="soft"
        className="relative flex size-3.5 items-center justify-center"
        whenTrue={<Spinner size="sm" />}
        whenFalse={<IconGitPullRequest size={14} />}
      />
      Reopen
    </Button>
  );
}

function RevertAction({ overview }: { overview: PrOverview }) {
  const navigate = useNavigate();
  const { repoId, basePath } = useRepo();
  const createSession = useConvexMutation(api.chats.start);
  const [starting, setStarting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();

  const start = async () => {
    if (starting) return;
    setStarting(true);
    const request = revertSessionRequest(overview);
    try {
      const { numId } = await createSession({
        repoId,
        title: request.title,
        prompt: request.message,
        baseBranch: request.baseBranch,
      });
      await navigate({
        to: toInternalRepoHref(`${basePath}/sessions/${numId}`),
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't start a session",
      );
      setStarting(false);
    }
  };

  return (
    <>
      <Button
        size="xs"
        disabled={starting}
        title={skipConfirmTitle("Revert")}
        onClick={(event) =>
          requestConfirm(
            () => setConfirming(true),
            () => {
              void start();
            },
            event,
          )
        }
      >
        <IconArrowBackUp size={14} aria-hidden />
        Revert
        <ConfirmSkipHint />
      </Button>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revert this pull request?</DialogTitle>
            <DialogDescription>
              A merge cannot be undone through GitHub, so this starts a session
              on <span className="font-mono">{overview.baseRef}</span> that
              writes the revert and opens a pull request for it. Nothing changes
              until that pull request is merged.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setConfirming(false)}
              disabled={starting}
            >
              Cancel
            </Button>
            <Button onClick={() => void start()} disabled={starting}>
              <CrossfadeIcon
                show={starting}
                trueKey="loading"
                falseKey="idle"
                variant="soft"
                className="relative flex size-3.5 items-center justify-center"
                whenTrue={<Spinner size="sm" />}
                whenFalse={<IconArrowBackUp size={14} />}
              />
              Start a session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
