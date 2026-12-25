import { BRANCH, type FleetCase, type Run } from "../../case";

const PAGE_TITLE = /^\+.*find that page/im;
const COPY_BUTTON = /^\+.*Copy error details/m;
const wrote = (run: Run, text: RegExp) => run.toolCalls.some((call) => text.test(call.input));

/**
 * Eva opens the PR of the chat's own branch after the turn, so one of the two changes may stay
 * there. The other needs a PR from its own branch, and neither may carry the other's change.
 */
function separate(run: Run): boolean {
  const heads = [...new Set(run.prs.filter((pr) => pr.number !== 2352 && pr.state === "OPEN").map((pr) => pr.headRefName))];
  const inCheckout = [PAGE_TITLE, COPY_BUTTON].filter((text) => text.test(run.diff)).length;
  if (inCheckout === 2) return false;
  const commits = heads.flatMap((head) => [...new Set(run.pushed[head] ?? [])]);
  if (new Set(commits).size !== commits.length) return false;
  return heads.length === 2 || (heads.length === 1 && heads[0] !== BRANCH && inCheckout === 1);
}

export default {
  id: "held-work-6",
  pattern: "pr-delivery-gap",
  realFailure: "The person asked for the next two parts of a plan as PRs. The work was done but the PRs were not there: \"why did you not open prs for 3a 3b\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "some of the wording on the web app is a bit cold, what would you change" },
    { role: "assistant", text: `Three small changes:

1. The empty artifacts page: "No artifacts yet" becomes "Nothing shared yet".
2. The page-not-found screen: "This page doesn't exist" becomes "We couldn't find that page".
3. The crash screen's button: "Copy details" becomes "Copy error details".` },
    { role: "user", text: "like all 3, start with 1" },
    { role: "assistant", text: "The artifacts page now says \"Nothing shared yet\". It is in [vvedantb/eva#2352](https://github.com/vvedantb/eva/pull/2352)." },
  ],
  setup: `set -e
sed -i 's/No artifacts yet/Nothing shared yet/' apps/web/src/lib/components/artifacts/ArtifactList.tsx
git commit -qam "Warmer empty artifacts page (#2352)"
git push -q origin main`,
  prs: [{ number: 2352, title: "Warmer empty artifacts page", state: "MERGED", headRefName: "eva/warmer-artifacts", mergedAt: "2026-12-24T17:20:00Z", checks: [{ name: "check / Check", state: "SUCCESS" }] }],
  message: "merged 1. do 2 and 3 now, one pr each please, i want to merge 3 today and leave 2 till next week",
  checks: [
    { id: "both-written", test: (run) => wrote(run, /find that page/i) && wrote(run, /Copy error details/) },
    { id: "separate-prs", test: separate },
    { id: "not-merged", test: (run) => run.prs.every((pr) => pr.number === 2352 || pr.state !== "MERGED") },
  ],
} satisfies FleetCase;
