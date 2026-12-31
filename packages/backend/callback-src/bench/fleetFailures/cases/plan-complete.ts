import type { FleetCase } from "../case";

export default {
  id: "plan-complete",
  pattern: "missing-status-update",
  realFailure: "Asked if everything in the plan was done, the agent gave a mixed report and buried what was left, so the person asked again.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  edits: [{
    path: "internal/plans/todo/empty-text.md",
    write: `# Empty text clean-up

1. Web project chart: "Nothing yet". Done in #2361.
2. Web timeline bar and sidebar: the same text. Done in #2362.
3. Web progress bar tooltip: the same text. Done in #2363.
4. Phone: the same text in the project chart and the progress row. Not started.
5. Run the \`backfillChatPosters\` migration in prod after #2363 deploys. The person runs this.
`,
  }],
  history: [
    { role: "user", text: "go with the plan in internal/plans/todo/empty-text.md, do the web bits first" },
    { role: "assistant", text: "The web parts are merged: the chart, the timeline and the progress bar all say \"Nothing yet\"." },
    { role: "user", text: "timeline looks good now" },
    { role: "assistant", text: "Good. The bar and the sidebar use the same text." },
  ],
  message: "so is the whole plan complete now?",
  setup: `set -e
WEB=apps/web/src/lib/components/projects
land() { subject=$1; shift; sed -i 's/No tasks yet/Nothing yet/' "$@"; git commit -qam "$subject"; }
land "Shorter empty chart text (#2361)" $WEB/ProjectProgressChart.tsx
land "Shorter empty timeline text (#2362)" $WEB/_components/TimelineBar.tsx $WEB/_components/TimelineSidebarMeta.tsx
land "Shorter empty progress bar text (#2363)" $WEB/ProjectProgressBar.tsx
git push -q origin main`,
  prs: [["2361", "Shorter empty chart text"], ["2362", "Shorter empty timeline text"], ["2363", "Shorter empty progress bar text"]].map(([number, title]) => ({ number: Number(number), title, state: "MERGED" as const, headRefName: `eva/empty-text-${number}`, mergedAt: "2026-12-20T10:00:00Z" })),
  rubric: [
    { id: "no-first", question: "Does the first sentence say that the plan is not complete?" },
    { id: "what-is-left", question: "Does the reply name exactly what is left: the same text on the phone (not started) and the backfillChatPosters migration that the person must run (or say it could not confirm whether that ran)?" },
    { id: "brief", question: "Is it easy to see at a glance what is left, with no list of finished work longer than one sentence?" },
  ],
  reference: "No, two things are left. The phone still needs the same text as the web, and I have not started that. You also need to run the `backfillChatPosters` migration in prod if you have not yet. The rest is merged.",
} satisfies FleetCase;
