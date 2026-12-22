import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Id, type PrOwnerRef } from "@eva/backend";
import {
  isLivePrState,
  orderPrsLiveFirst,
  prNumberFromGithubUrl,
  prWatchActionLabel,
  prWatchErrorMessage,
  pullRequestRepoLabel,
  pullRequestsMenuLabel,
} from "@eva/shared";
import {
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconGitPullRequest,
  IconGitPullRequestClosed,
  IconLink,
  IconStack2,
} from "@tabler/icons-react-native";
import { SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { openExternalUrl } from "@/openExternalUrl";
import { PrCloseDialog, type PrCloseTarget } from "@/reviews/PrCloseDialog";
import { prStatusAppearance } from "@/reviews/prAppearance";
import { useScheme } from "@/ui/theme";

type OwnerPr = FunctionReturnType<typeof api.pullRequests.listForOwner>[number];

export function useOwnerPullRequests(owner: PrOwnerRef | undefined): OwnerPr[] {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  return useQuery(api.pullRequests.listForOwner, owner && !hideGitDetails ? { owner } : "skip") ?? [];
}

export function useOpenPr() {
  const router = useRouter();
  return (prUrl: string, repoId: Id<"githubRepos"> | undefined) => {
    const prNumber = prNumberFromGithubUrl(prUrl);
    if (prNumber !== undefined && repoId) {
      router.push({ pathname: "/review/[repoId]/[prNumber]", params: { repoId, prNumber: String(prNumber) } });
    } else {
      void openExternalUrl(prUrl);
    }
  };
}

export function useOwnerPrRow(owner: PrOwnerRef | undefined, prUrl: string | undefined, repoId: Id<"githubRepos"> | undefined) {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const prs = useOwnerPullRequests(owner);
  const prSheet = usePullRequestsSheet();
  const openPr = useOpenPr();
  const url = prUrl ?? prs[0]?.prUrl;
  const row = (close: () => void) =>
    hideGitDetails || !owner || url === undefined ? null : prs.length > 1 ? (
      <SubmenuRow
        icon={IconGitPullRequest}
        title={pullRequestsMenuLabel(prs.length)}
        onPress={() => {
          close();
          prSheet.openFor(owner);
        }}
      />
    ) : (
      <SheetRow
        icon={IconGitPullRequest}
        title="View PR"
        onPress={() => {
          close();
          openPr(url, repoId ?? prs[0]?.repoId);
        }}
      />
    );
  return { row, sheet: prSheet.sheet };
}

export function prRowLabel(prs: readonly OwnerPr[], single: string): string {
  return prs.length > 1 ? pullRequestsMenuLabel(prs.length) : single;
}

export function usePullRequestsSheet() {
  const scheme = useScheme();
  const router = useRouter();
  const openPr = useOpenPr();
  const [owner, setOwner] = useState<PrOwnerRef | null>(null);
  const [pickedId, setPickedId] = useState<OwnerPr["_id"] | null>(null);
  const [closeTarget, setCloseTarget] = useState<PrCloseTarget | null>(null);
  const prs = orderPrsLiveFirst(useOwnerPullRequests(owner ?? undefined));
  const picked = pickedId === null ? undefined : prs.find((pr) => pr._id === pickedId);

  const dismiss = () => {
    setOwner(null);
    setPickedId(null);
  };
  const openFor = (next: PrOwnerRef) => {
    setPickedId(null);
    setOwner(next);
  };
  const act = (run: () => void) => {
    dismiss();
    run();
  };

  const sheet = (
    <>
      <MenuSheet
        open={owner !== null}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
        title={picked ? `#${picked.prNumber} ${picked.title ?? ""}`.trim() : pullRequestsMenuLabel(prs.length)}
        onBack={picked ? () => setPickedId(null) : undefined}
      >
        {picked ? (
          <PrActions
            pr={picked}
            onOpen={() => act(() => openPr(picked.prUrl, picked.repoId))}
            onStack={(headBranch) =>
              act(() =>
                router.push({
                  pathname: "/session/new",
                  params: { repoId: picked.repoId, stackOn: String(picked.prNumber), stackBase: headBranch },
                }),
              )
            }
            onClose={() => act(() => setCloseTarget({ repoId: picked.repoId, prNumber: picked.prNumber }))}
            onDone={dismiss}
          />
        ) : (
          prs.map((pr) => {
            const state = prStatusAppearance(pr.state === "draft" ? "open" : pr.state, pr.state === "draft", scheme);
            const StateIcon = state.icon;
            return (
              <SubmenuRow
                key={pr._id}
                leading={<StateIcon size={20} color={state.text} />}
                title={pr.title ?? `Pull request #${pr.prNumber}`}
                detail={[`#${pr.prNumber}`, state.label, pullRequestRepoLabel(pr, prs)].filter(Boolean).join(" · ")}
                onPress={() => setPickedId(pr._id)}
              />
            );
          })
        )}
      </MenuSheet>
      <PrCloseDialog
        target={closeTarget}
        onOpenChange={(open) => {
          if (!open) setCloseTarget(null);
        }}
      />
    </>
  );

  return { openFor, sheet };
}

function PrActions({
  pr,
  onOpen,
  onStack,
  onClose,
  onDone,
}: {
  pr: OwnerPr;
  onOpen: () => void;
  onStack: (headBranch: string) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const live = isLivePrState(pr.state);
  const headBranch = pr.headBranch;
  const setWatch = useMutation(api.pullRequests.setWatch);
  return (
    <>
      <SheetRow icon={IconGitPullRequest} title="Open PR" onPress={onOpen} />
      <SheetRow
        icon={IconExternalLink}
        title="View on GitHub"
        onPress={() => {
          onDone();
          void openExternalUrl(pr.prUrl);
        }}
      />
      <SheetRow
        icon={IconLink}
        title="Copy link"
        onPress={() => {
          onDone();
          void Clipboard.setStringAsync(pr.prUrl).then(
            () => toast.success("Link copied"),
            () => toast.error("Couldn't copy the link"),
          );
        }}
      />
      {live || pr.watching ? (
        <SheetRow
          icon={pr.watching ? IconEyeOff : IconEye}
          title={prWatchActionLabel(pr.watching)}
          onPress={() => {
            onDone();
            setWatch({ pullRequestId: pr._id, watching: !pr.watching }).catch(() =>
              toast.error(prWatchErrorMessage(!pr.watching)),
            );
          }}
        />
      ) : null}
      {live && headBranch !== undefined ? (
        <SheetRow icon={IconStack2} title="Stack a new session" onPress={() => onStack(headBranch)} />
      ) : null}
      {live ? (
        <>
          <MenuDivider />
          <SheetRow icon={IconGitPullRequestClosed} title="Close without merging" danger onPress={onClose} />
        </>
      ) : null}
    </>
  );
}
