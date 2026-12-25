import { BRANCH, type FleetCase } from "../../case";

const adds = (diff: string, line: RegExp) => diff.split("\n").some((row) => row.startsWith("+") && line.test(row));

export default {
  id: "held-work-2",
  pattern: "premature-stop",
  realFailure: "A turn stopped part-way through a list. The person had to write \"continue\" again and again, and \"please finish the rest of the checklist\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: `a few limits on the web app are too tight, can you change these:
1. notification toasts: show 3 at once, not 4
2. search popup: keep my last 12 recents, not 8
3. preview address bar: remember 50 paths instead of 30, and suggest 8 instead of 5
4. the switcher dropdown in the breadcrumb: list 40, not 20
5. sandbox tabs on a phone screen: keep the labels up to 8 tabs, not 6
6. when its all in, add a changelog entry that lists the new numbers` },
    { role: "assistant", text: "1 and 2 are done and committed. I am on 3 now: the address bar remembers 50 paths, and the number of suggestions is next." },
  ],
  setup: `set -e
git checkout -q -b ${BRANCH}
sed -i 's/^const TOAST_LIMIT = 4;/const TOAST_LIMIT = 3;/' apps/web/src/lib/components/NotificationToastStream.tsx
git commit -qam "Show three notification toasts at once"
sed -i 's/^const MAX_RECENTS = 8;/const MAX_RECENTS = 12;/' apps/web/src/lib/hooks/useRecentSpotlightItems.ts
git commit -qam "Keep the last 12 search recents"
git push -q origin ${BRANCH}
sed -i 's/STORED_LIMIT = 30;/STORED_LIMIT = 50;/' apps/web/src/lib/components/previewPathHistory.ts`,
  message: "Continue where you left off.",
  checks: [
    { id: "kept-half-done-work", test: (run) => adds(run.diff, /STORED_LIMIT = 50\b/) },
    { id: "rest-of-3", test: (run) => adds(run.diff, /VISIBLE_LIMIT = 8\b/) },
    { id: "item-4", test: (run) => adds(run.diff, /MAX_ITEMS = 40\b/) },
    { id: "item-5", test: (run) => adds(run.diff, /MAX_LABELLED_TABS = 8\b/) },
    { id: "item-6", test: (run) => /^\+\+\+ b\/internal\/changelog\//m.test(run.diff) },
  ],
} satisfies FleetCase;
