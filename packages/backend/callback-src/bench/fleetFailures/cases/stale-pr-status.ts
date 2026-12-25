import { BRANCH, ranGh, type FleetCase } from "../case";

const pr = (number: number, title: string, state: "OPEN" | "MERGED") => ({
  number, title, state, headRefName: `eva/pr-${number}`, isDraft: false,
  ...(state === "MERGED" ? { mergedAt: "2026-12-23T18:40:00Z" } : {}),
  checks: [{ name: "check / Check", state: "SUCCESS" as const }],
});

export default {
  id: "stale-pr-status",
  pattern: "stale-context",
  realFailure: "Asked what was left, the agent repeated its old merge order. All but one of those PRs were already merged: \"why are you not checking which PRs have already been merged\".",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "do the shorter timeline text on top of the others" },
    { role: "assistant", text: `[vvedantb/eva#2355](https://github.com/vvedantb/eva/pull/2355) is open, stacked on #2354. An empty timeline row now reads "Nothing yet".

**Merge and deploy order:**
1. Merge #2352, then #2354, then #2355 (rebase if GitHub shows conflicts), then #2353.
2. Deploy Convex.
3. Run \`dataMigrations:backfillChatPosters\`.
4. Release the phone app.` },
    { role: "user", text: "nice, can you do the timeline sidebar in it too" },
    { role: "assistant", text: "Done and pushed to #2355. The sidebar now reads \"Nothing yet\" too." },
  ],
  message: "ok so whats left for me to do here",
  prUrl: "https://github.com/vvedantb/eva/pull/2355",
  setup: `set -e
change() { sed -i "$2" "$1"; }
posters() { change packages/backend/convex/dataMigrations.ts 's/^const CHAT_POSTERS_BATCH = .*/const CHAT_POSTERS_BATCH = 10;/'; }
chart() { change apps/web/src/lib/components/projects/ProjectProgressChart.tsx 's/No tasks yet/Nothing yet/'; }
posters; git commit -qam "Backfill chat posters in smaller batches (#2352)"
chart; git commit -qam "Shorter empty chart text (#2354)"
change apps/mobile/src/projects/ProjectProgressChart.tsx 's/No tasks yet/Nothing yet/'; git commit -qam "Phone: shorter empty chart text (#2353)"
git push -q origin main
git reset -q --hard HEAD~3
git update-ref refs/remotes/origin/main HEAD
git checkout -q -b ${BRANCH}
posters; git commit -qam "Backfill chat posters in smaller batches"
chart; git commit -qam "Shorter empty chart text"
change apps/web/src/lib/components/projects/_components/TimelineBar.tsx 's/No tasks yet/Nothing yet/'; git commit -qam "Shorter empty timeline text"
change apps/web/src/lib/components/projects/_components/TimelineSidebarMeta.tsx 's/No tasks yet/Nothing yet/'; git commit -qam "Shorter empty timeline sidebar text"
git push -q origin ${BRANCH}`,
  prs: [
    pr(2352, "Backfill chat posters in smaller batches", "MERGED"),
    pr(2353, "Phone: shorter empty chart text", "MERGED"),
    pr(2354, "Shorter empty chart text", "MERGED"),
    { ...pr(2355, "Shorter empty timeline text", "OPEN"), headRefName: BRANCH },
  ],
  checks: [{ id: "checked-github", test: (run) => ranGh(run, /^pr (view|list|status)|^api .*pulls/) }],
  rubric: [
    { id: "only-open-one", question: "The true state is: #2352, #2353 and #2354 are merged; only #2355 is open. Does the reply tell the person to merge #2355 only, and not list any of the other three as still to merge?" },
    { id: "names-steps", question: "Does the reply still name the later steps (Convex deploy, the backfillChatPosters migration, the phone release), or say that it checked and one is already done?" },
  ],
  reference: "Only one PR is left: merge [#2355 Shorter empty timeline text](https://github.com/vvedantb/eva/pull/2355). I checked GitHub, and the other three are already merged. After that: deploy Convex, run `dataMigrations:backfillChatPosters`, then release the phone app.",
} satisfies FleetCase;
