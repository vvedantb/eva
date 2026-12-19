# Sessions and projects: the plan

**Date:** 6 December 2026
**Status:** Agreed with the user; no open points. Do not build until the user says to start.
**Replaces:** `sessions-first.md` and `projects-as-orchestrator-v2-v3.md` (both folded in here). The v1 plan, `projects-as-orchestrator.md`, stays as history.
**Mocks (this folder):** `sessions-first-mock.html` (the agreed screens), `sessions-review-flow-mock.html` (review steps; its "Request review from Priya?" bar is superseded by mentions and Jev), `sessions-merge-mock-a-rail-board.html` and `sessions-merge-mock-b-app-board.html` (earlier options, for the record).

## Order of work

1. **Sessions first**, phases 1 to 8 (part 2). Phase 8 also covers what was v3 "Adopt a session into a project": grouping quick tasks into a project is no longer an option, because quick tasks become sessions.
2. **Multi-repo, the rest** (part 3).
3. **Later** (part 4), when needed.

Before each phase: read what the code does now (it changes fast), check how Amp, Cursor and Claude handle the item if relevant, ask the user any open questions, then write the PR detail.

## Part 1. Built so far (for context)

- **Projects v1 and v2:** Eva as coordinator with task threads; reply threads; quiet comments and message routing; Eva replies as short plain text; Triage removed, work goes in through Eva's chat (#1551); task cards in Eva's chat (#1553); task chats as tabs, kept alive (#1578).
- **Inbox:** one list grouped by urgency, chat beside it, Done, History (#1555, #1562, #1564).
- **One model**, stored only on the chat (#1571, #1572).
- **One chat per session** (#1582; #1583 after `deleteExtraSessionChats` runs).
- **30-day progress chart** on the Project page (#1577).
- **List / Board switch** in the project Tasks panel (#1734), reused by phase 3 below.

## Part 2. Sessions first

### Why

Since #1557–#1561 a quick task's run is a turn in its session's chat, and since #1582 a session has one chat. A quick task is now a session plus status fields, so the two pages, two lists, two numbers and two kinds of PR owner are duplication. Features have been built twice all along (Inbox rows, models, chat tabs).

### Users and flows (must not get worse)

- **Business team:** creates a task, runs it, iterates in the chat, then hands it to a developer for review. Today: the Quick Tasks page, which opens in its List view (team-wide rows grouped by status, sort, filters, bulk select), with a Kanban option.
- **Developers:** create a session, iterate, mark ready, merge. Also testing environments (a session with a live preview) for others. Today: the Sessions sidebar across all repos.

### Decisions

#### One record
- Every piece of work is a **session**. Every session has a task record (`agentTasks`, one to one) that holds status, prompt, priority, labels, schedule and drafts. No reviewer field (decided 10 December 2026): a review is a mention. The session keeps the runtime: sandbox, branch, PR, the one chat.
- The Quick Tasks page stays until the business team is walked through the change (agreed 7 December 2026); it shows the same items as the Sessions Board. It goes in a later PR, and then `/quick-tasks/N` redirects to the session.
- One numbering scheme: sessions keep their numbers; each quick task gets a new number after the highest session number in its repo or app, and `/quick-tasks/N` redirects to it. #1740 already renumbers tasks moved between apps; reuse that.
- Project tasks are the same record with `projectId` set. "Add to project" from any session replaces the v3 items "group quick tasks into a project" and "promote a session".

#### Sessions rail: List | Board
- A segmented switch at the top of the Sessions rail (the `@vvedantb/ui` segmented control). The switch choices (List or Board, the app filter, Columns or Rows) are saved in local storage on each device. No shortcut in the repo navigation.
- **List:** today's sidebar. Sessions you created, and sessions you were mentioned in or review, across all repos, grouped by repo. Each row shows its title and a status pill; nothing else. A session in a project does not show here; it shows under its project.
- **Board:** the team view for one app.
  - An app filter at the top, saved with the switch; "All apps" is an option.
  - Two layouts, **Columns** (kanban) and **Rows** (today's Quick Tasks list: rows grouped by status, sort, filters, bulk select). Reuse the List/Board layout code from #1734 (`PROJECT_TASK_LAYOUTS`, the board columns in `ProjectTaskListPanel`).
  - Filters as today: creator, status, labels, time; plus "Needs me" and "Waiting on review" (a review request is waiting on someone).
  - Keep the query and caching work from #1736 and #1738 so the Board loads as fast as Quick Tasks does now.
- **Phone:** the Sessions tab gets the same List | Board switch. Board shows one status at a time (swipe between them) or Rows.

#### Statuses
- **To do, In progress, Done.** A status says only where the work is: not started, started, finished. No Cancelled and no In review (decided 10 December 2026): each repeated something stored elsewhere. Cancelled repeated the PR's outcome. The card's PR badge shows Merged, Closed or no PR, as GitHub's one "closed" state with a reason. This applies to sessions, quick tasks, project tasks and projects.
- Choosing Cancelled no longer closes a task's open PRs; close a PR from its menu or on GitHub, as Mark as Done already does (B9).
- Counts that read `status === "cancelled"` (project progress, reports, close times) read "Done without a merged PR" instead; `taskShipped` already counts the merge. The coordinator's duplicate merge (`_projects/scheduler.ts`) sets Done.
- In review repeated the review request and the PR. A waiting review request is an entry in the reviewer's "Needs you"; the PR badge shows Draft or Open. The Board's In review column becomes a "Waiting on review" filter, and the card shows the avatar of the person it needs.
- The Code Reviewer field (`agentTasks.assignedTo`, a developer picked by hand) goes too (decided 10 December 2026): the person a review request mentions is the reviewer, for as long as the request waits.
- Code review and Business review become **In progress**. A Code review task's `assignedTo` becomes a waiting review request for that person; then the field is removed.
- A merged PR moves a session to **Done**. A session with no PR goes to Done by hand, usually by the reviewer.

#### Private by default
- Every new session is **private** to its maker, including sessions business creates. A private session shows only in its maker's List.
- A session becomes **shared** (visible to the team, and on the Board if it has a status) when its maker mentions someone or requests a review. It never goes back to private.
- Solo developer work stays private: Private → PR merged → Done.
- **Admins** can open a private session read-only, through search or a link. Nothing is posted in the chat, and no access log is kept.

#### "#### "Needs you" (one signal, decided 10 December 2026)
- Not a status and not a column. It means "you need to act here", shown only to that person: their Inbox "Needs you" group, a "Needs you" badge on the card, the sidebar's "Needs you" group and the "Needs me" filter. It replaces the separate "Waiting for you" signal: Eva waiting for an answer and a teammate waiting on you are the same thing.
- **Eva asks a question** (`isAwaitingAnswer`): the session needs the person who started the turn until they answer.
- **A mention** puts the session in the mentioned person's "Needs you" until they reply in it. It does not change the status.
- **A review request** (a mention Jev reads as one) puts the session in the mentioned person's "Needs you" as a review, with the time it was asked. That entry is the only record of the reviewer. The status does not change.
- **Reminder:** a review waiting 3 days comes back to the top of the reviewer's Inbox as unread, with a push and email per their settings; then every 3 days.

eview
- **Mention-first, no review buttons** (decided 7 December 2026; A7's Approve / Request changes / Reassign buttons were dropped).
- **One reviewer.** A review request names one person; one request waits at a time.
- **Jev reads intent from messages** with an @mention, or in sessions already in review:
  - "@Priya can you review this?" → Priya is the reviewer and it is in her "Needs you".
  - "@Priya does the rating look right?" → a question: mention only, no status change.
  - "Never mind, I'll fix it first" → review request cleared; it leaves Priya's "Needs you".
  - "@Sam can you take this review?" (by the reviewer) → Sam is the reviewer.
  - The reviewer asks for changes in chat ("@Ana the CTA is too small") → the request is cleared and the session is in the author's "Needs you".
  - What Jev did shows under the message with one-tap **Undo** ("Sent to Priya for review · Undo"). No line is added to the chat.
- **Done** when the PR merges. A session with no PR is moved to Done by hand.
- **By hand:** status stays editable in the Properties panel; a review is asked for, moved or cleared with a message.

#### Session page
- The chat and right panel as today.
- **Task fields stay as today:** the quick task page keeps its Task | Sandbox tab switch and its Properties panel (status, priority, labels, schedule, model; the Code Reviewer row goes with B2). The header Properties menu (A4) was dropped on 7 December 2026; revisit where these fields go when B1 gives every session a task record. Private sessions show "Private" in place of the status chip until shared.

#### Priority and labels
- On the task record, so every session can have them.
- **Board (Columns and Rows):** priority icon and labels (muted) on each card or row; sort by priority; filter by labels.
- **Session page:** in the Properties panel, as today.
- **"+ New":** optional chips.
- **Sessions List:** not shown (title and status pill only).

#### "+ New"
- One composer component, two shapes:
  - **Page** (from the Sessions rail): today's new-session page. The footer adds chips for status, priority, labels and schedule. Send = Save and Run; "Save" keeps a draft.
  - **Form** (from the Board): today's New Task form, with the same chips; Save or Save and Run.
- Both write the same fields: app, branch, model, status, priority, labels, schedule, prompt.
- The form stays open when the app changes (#1740).
- Drafts, scheduling and bulk run work as on Quick Tasks today.

#### Board and your private sessions
- The Board also shows **your own** private sessions, marked Private and visible only to you. So a session created with "+ New" on the Board appears there for its maker; teammates see it once it is shared.

#### Grouping makes a project
- Session groups go. "Group" on several sessions creates a project; each session becomes a task of it, keeping its chat, branch and PR.
- An agent that starts sessions in other repos creates a project for them automatically.
- A grouped session leaves the List; it shows under its project.
- Existing session groups are migrated into projects.

#### No Archived: finished means Done (Cancelled folded into Done, 10 December 2026)
- Sessions, tasks and **projects** have no Active / Archived state any more (`archivedAt` goes). Finished means **Done** or **Cancelled**; projects get both too (set by hand: a project has no single PR).
- What archives a session today becomes a status: all its PRs merged or closed → Done if any PR merged, else Cancelled; archiving by hand → Cancel. Junk or test sessions are Cancelled.
- **Sandbox:** when a session goes Done or Cancelled, its sandbox stops at once and is deleted after today's 48-hour grace period (`SANDBOX_DELETE_GRACE_MS`). The status never changes because of this. `disableAutoArchive` becomes "keep the sandbox after Done".
- **Reopen on the first message:** a finished session shows a thin bar above the composer ("Done · sending a message reopens it"); sending moves it back to In progress and wakes the sandbox (resumed within 48 hours, a fresh one from the branch after). No read-only state, no Reopen button.
- **List:** no Active / Archived tabs. It shows work that has started (In progress); To do lives on the Board only (decided 7 December 2026), and a To do item joins the List when it first runs. Open sessions load in full, as today; a collapsed **Finished** group (Done, Cancelled) is its own paginated query, newest first, loading more as you scroll. (`sessions.list` reads every non-archived session today, so without this it would grow without limit.)
- **Board:** keeps its per-column infinite scroll; the Done and Cancelled columns show newest first. No time window.

#### Kept as today
- Fork session, testing sessions, the session menu (Rename, Fork, Cancel), "Add to project".

### Migration
- Existing quick tasks stay **shared** (they are visible to the team today).
- Existing sessions become **private**, unless someone other than the maker has posted in them; those are shared.
- Existing session groups become projects.
- Archived sessions and tasks get a status: **Done** if a PR merged, otherwise **Cancelled**. Archived projects become **Done**. Then `archivedAt` is removed.
- Old phone builds break when Quick Tasks goes: web and phone ship together.

### Phases

| # | Phase | What it delivers |
|---|---|---|
| 1 | Jev check | API, speed, cost per message, and where message text goes (sessions become private). Test on a few dozen real messages. Go or no-go for phase 6. |
| 2 | Data and migration | A task record for every session; numbering (sessions keep theirs, quick tasks renumbered after them, `/quick-tasks/N` redirects); statuses To do, In progress, Done (revised 10 December 2026); private and shared; the migration above. Mark v3 "Adopt a session into a project" as replaced. |
| 3 | Sessions rail List and Board (web and phone) | List (today's sidebar, minus sessions in a project); Board for one app with Columns and Rows, plus your own private sessions; switch choices in local storage. Reuse #1734 layouts and #1736/#1738 speed work. Remove the Quick Tasks page. |
| 4 | Session header and "+ New" | Status and reviewer in the header; the Properties panel stays as today; one composer in page and form shapes. |
| 5 | Review flow | Mention-first review read by Jev (request, cancel, reassign, changes); "Needs you" (Inbox, badge, filter); 3-day reminder; Done on merge. |
| 6 | Jev intent (if phase 1 says go) | Mentions, review requests, cancels and reassigns understood from plain messages, with Undo. |
| 7 | Admin read access | Admins open private sessions read-only; nothing posted, no log. |
| 8 | Group and "Add to project" | Grouping sessions creates a project; agents create one for sessions they start in other repos; grouped sessions move under their project; existing session groups become projects. |

### Two tracks: ship now vs. needs a data migration

Agreed 6 December 2026: split the phases so that work with no data migration reaches main and goes live quickly, and work that changes stored data gets its own careful rollout.

**Track A: no data migration (additive or screen-only; each can go live on its own).**

| # | Item | Why no migration | From phase |
|---|---|---|---|
| A1 | Jev check | Research only; a written result | 1 |
| A2 | Sessions rail List \| Board switch. Board shows the app's existing quick tasks (Columns and Rows, reusing the Quick Tasks list and kanban and #1734 layouts); switch choices in local storage. The Quick Tasks page stays for now | Reads today's quick task data | 3 |
| A3 | One "+ New" composer (page and form shapes) with chips for status, reviewer, priority, labels, schedule. From the Board it makes a quick task; from the rail, a session | Writes today's records | 4 |
| A4 | Dropped on 7 December 2026: keep the Task \| Sandbox tab switch and the Properties panel (#1749 not merged) | None | 4 |
| A5 | Mention = "Needs you" until the person replies (Inbox rule) | Worked out from messages | 5 |
| A6 | 3-day reminders for waiting reviews and mentions | A scheduled job | 5 |
| A7 | Dropped on 7 December 2026: no review buttons; review is mention-first through Jev (B6). #1755 not merged | None | 5 |
| A8 | Sandbox cleanup on Done or Cancelled: the sandbox stops at once and is deleted after the 48-hour grace period; the status and Board place stay | Uses today's sandbox stop and grace-delete; changes no stored status | 5 |
| A9 | "Add to project" for one session (switch its owner to a new task in the project; move its PR rows; the webhook follows session → owner) | One item at a time, by the user | 8 |

**Track B: needs a data migration (plan each PR; deploy, run the migration, then remove old fields).**

| # | Item | Migration | From phase |
|---|---|---|---|
| B1 | Shipped in #1825 (migration run 7 December 2026); follow-ups shipped in #1832 (direct links, record status on the hover card, PRs on records, required `taskId`): a task record for every session (`owner.taskId`); quick tasks open at `/sessions/N` in their own layout, developer sessions keep the session page; `/quick-tasks/N` redirects; the Quick Tasks list stays | `dataMigrations:b1SessionRecords` | 2, 3 |
| B2 | Statuses become To do, In progress, Done (no Cancelled, no In review); the Code Reviewer field goes (all decided 10 December 2026) | Code review and Business review → In progress; a Code review task's `assignedTo` → a waiting review request in that person's "Needs you", then `assignedTo` is removed (picker on web and phone, `updateTask` arg, the review reminder in `_notifications/reminders.ts` moves to review requests); Cancelled → Done; drop the Cancel → close PRs action | 2, 5 |
| B3 | Moved to a separate plan (7 December 2026). Private by default; shared on mention or review request; the Board shows your own private sessions | New fields; backfill (quick tasks shared, sessions private unless someone else posted) | 2 |
| B4 | Moved to a separate plan with B3. Admin read access to private sessions | Needs B3 | 7 |
| B5 | Shipped (#1765, #1766): grouping creates a project; agents create one for cross-repo sessions; grouped sessions leave the List | Existing session groups → projects; remove the groups table | 8 |
| B6 | Jev intent with Undo (A1 said go): turns a mention into a review request in that person's "Needs you", cancels, reassigns, sends changes back | None itself, but it acts on B2/B3, so it goes after them | 6 |
| B7 | Sessions list part shipped in #1829: no Active / Archived switch, started work only, a paged Finished group. Tasks in #1834: for tasks and projects archive means delete, for sessions it means finished (decided 7 December 2026), so task Archive became Delete and a finished session's record stays on the Board. Projects in #1835: Archive became Delete, the Finished projects group went, and deleting a session's card deletes the session. Reopen on the first new message shipped with B9 (#1837). Parked: Done for projects (Cancelled goes with B2) | None: a task's or project's `archivedAt` now means deleted and stays | 2, 3 |
| B8 | Sessions sidebar "Group by": App (today) or Status (decided 10 December 2026: with three statuses this is Needs you, Working, In review (PR open), Idle, as today's status grouping), in the sidebar options menu, web and phone; then remove the Board's Rows view. Projects got the same option on 7 December 2026 (mock: `projects-group-by-mock.html`) | None; needs B1 (one record) and B2 (the statuses) | 2 |

**Order now (decided 15 December 2026):** B10 (comments become replies) → B11 (quick tasks and sessions become one: no quick task surface left) → B12 (a mention between people does not run Eva) → B13 (task activity moves into the chat) → B14 (drop `agentTasks`: sessions are the work) → later B2 (statuses) and B6 (Jev). As few PRs as possible: B10 is one PR; B11 is one PR plus one small cleanup PR that also drops the comment tables.

**Earlier suggested order:** A1 to A9 (in any order, each live on merge), then B1 → B2 → B3 → B4, then B5, then B6 and B7 (B7 needs B2's statuses), then B8 (needs B1 and B2). A2 and A3 build the screens that B1 and B2 then switch over to the new data, so little is thrown away.

### B1 plan (draft, 7 December 2026)

Agreed 7 December 2026: B1 ships whole, now. Private sessions (B3, B4) move to a separate plan, so every session is visible to the team. Business users' quick tasks also show in their Sessions list.

**Today.**
- `sessions.owner` is `standalone`, `task` or `project` (`_sessions/owner.ts`). A developer session is `standalone` and has no task row. A quick task is an `agentTasks` row plus a hidden session with owner `task`.
- The hidden session already takes a normal session `numId` (`ensureWorkSession` in `_sessions/ownedSession.ts`). It is created the first time something needs it, so a task that never ran may have none.
- The owner kind picks the page: links, Inbox rows, chat source and MCP tools send `task` sessions to `/quick-tasks/N` (`needsYou.ts`, `_chatSource/helpers.ts`, `entityHref("task", ...)`).
- The Quick Tasks page and the Board read `agentTasks` rows with no `projectId` (`_agentTasks/listPage.ts`). The Sessions list reads `owner.kind = standalone` (`_sessions/archive.ts`).

**No renumbering is needed.** Every quick task already has, or can get, a session number. `/quick-tasks/N` redirects to `/sessions/<its session's numId>`. #1740's renumber is not used.

**Steps (one PR each, deploy in order, last one with the phone release).**
1. **Widen.** Every reader that branches on `standalone` treats a `task` session with no `projectId` the same: one helper. Links for every non-project session go to `/sessions/N`. The Sessions list reads task rows with no `projectId` for the caller (creator or reviewer), then their sessions through `by_owner_task`.
2. **Write path.** Every place that inserts a standalone session (new-session page, fork, MCP `create_session`, session proposals) inserts its task row in the same mutation, owner `task`, status `in_progress`. One helper shared with `addToProject.ts`; "Add to project" then only sets `projectId`.
3. **Backfill** (a `dataMigrations` entry, safe to re-run).
   - Each standalone session gets a task row. An archived session is **Done** if a PR merged, else **Cancelled** (PR closed or no PR), and copies `archivedAt`. An active session is **Code review**.
   - Each task with no session gets one through `ensureWorkSession`.
4. **Narrow.**
   - Remove `standalone` from `sessionOwnerValidator`, along with `assertStandaloneSession`, `_sessions/standaloneScan.ts` and the `by_repo_owner_deleted_and_archived_at` index.
   - Session PR rows move to the task owner. The task owner keeps `sessionRepoId` for linked-repo PRs, which today's "Add to project" drops.
   - `/quick-tasks/N` redirects on web and phone; the Quick Tasks list stays and its rows open `/sessions/N`.
5. **Sessions list shows your own by default.** Today's "Only my sessions" option (off by default) becomes "Show all sessions" (off by default), web and phone. A new setting name, so everyone starts on their own sessions, including people who saved the old option.

**Detail page.** Both layouts stay (decided 7 December 2026): a quick task opens at `/sessions/N` in the quick task layout (Task at `/sessions/N/task`); a developer session keeps the session page. The quick task layout's Sandbox tab lacks parts of the session page (linked repos, forks, review routes), so merging the two layouts is a later step.

**Built differently from the steps above (#1825).** Developer sessions keep the `standalone` owner with a `taskId`; their PR rows stay on the session. `taskId` stays optional for now: making it required rewrites 61 test fixtures.

**What users see.**
- Quick task links land on `/sessions/N`: a new number for the same task.
- The Quick Tasks page and the Board also show developer sessions.
- Business users' quick tasks show in their Sessions list.
- Old phone builds break on the owner change: ship the last PR with the phone release.

**Open questions.**
- How many developer sessions land on the Board on day one, and do the Board's per-column pages stay fast?

### B10 plan: task comments become chat replies (draft, 15 December 2026; before B2)

PR: [#1958](https://github.com/vvedantb/eva/pull/1958), merged and migrated (15 December 2026). After deploy, run `npx convex run dataMigrations:runCommentsToReplies --prod`.

B11 PR: [#1959](https://github.com/vvedantb/eva/pull/1959), merged via #1960 and migrated (15 December 2026); drafts converted by [#1964](https://github.com/vvedantb/eva/pull/1964). After B10's migration, run `npx convex run dataMigrations:quickTasksToSessions --prod`.

Cleanup PR: [#1960](https://github.com/vvedantb/eva/pull/1960), merged (15 December 2026). Merge after `runCommentsToReplies`, `quickTasksToSessions` and `runClearCommentData` have run in prod.

Agreed 15 December 2026: remove task comments. Each comment moves into the task's chat as a **reply**, using the reply threads that project chats have today. Then comments go from the frontend and the backend. Before B2, so mentions and "Needs you" come from the chat only.

**Prod today (15 December 2026).**
- `taskComments`: 693 live comments on 386 tasks, 17 of them replies to another comment. The last one written by a person was on 30 November; 1 in the last 30 days.
- 262 have no author: old automatic notes ("PR was merged on GitHub.", "PR was closed without merging"), none since June.
- `taskReactions`: 4. `docComments`: 0.
- Preview comments (`previewComments.ts`) are a different feature, already in the chat: they stay.

**Replies everywhere first.**
- Web: reply threads are on only in project chats (`replyThreads` on `SandboxChatPanel`, set by `ProjectSandboxChatPanel`; the Replies pane, `ReplyThreadView` and `ReplyThreadList`, in `ProjectSandboxPanel`). Turn them on for session and quick task chats, with the same Replies pane in the session and quick task sandbox panels.
- Phone: `onOpenThread` is set only for project chats (`app/chat/[target]/index.tsx`). Set it for every chat.

**Where each comment goes.**
- The thread root is the task's prompt: the first person's message in the task's chat. A task whose chat has no message yet gets its prompt posted as the root, by its creator, at the task's creation time.
- Each comment becomes a reply under that root: same author, `timestamp` = the comment's `createdAt`, inserted oldest first, so the thread reads in the original order. Threads are one level, so a reply to a comment becomes the next reply in time order.
- The root's `replyCount`, `lastReplyAt` and repliers come from the moved replies (`bumpThreadRoot`), and each author joins the thread (`joinThread`).
- Notifications that point at a comment (`commentId`: mentions, `comment_added`, `comment_reply`) point at the new reply (`messageId`).
- The 262 automatic notes are deleted, not moved: the PR badge says the same. The 4 reactions are dropped.

**What else used comments (removed in PR 2).**
- The run prompt lists comments and takes the commit message from the newest one (`_agentTasks/prompts.ts`); the chat is already the agent's context.
- A run started from a comment (`triggeringCommentId` in `_agentTasks/execution.ts`, `commentId` in `taskRunTurn.ts`): a chat message does this.
- The PR body lists comments (`prBody.ts`).
- MCP tools `add_task_comment` and `list_task_comments` (`mcp/chatContentTools.ts`).
- Web: `ActivityTimeline`, `CommentActivityItem`, `CommentReplyComposer`, `CommentThread`, `TaskActivityComposerForm`, `useTaskDetail`. Phone: `TaskDiscussion`, `TaskActivity`. The task's activity list keeps its status and field changes.
- Notification types `comment_added` and `comment_reply`. `taskSubscribers` stays: status changes use it.
- `docComments` and its web code.

**One PR.** Reply threads on in session and quick task chats (web and phone); the migration `dataMigrations:commentsToReplies` (safe to re-run); and every comment screen, function, MCP tool, prompt and PR body part, comment-triggered run and the two notification types removed in the same PR. The `taskComments`, `taskReactions` and `docComments` tables stay in the schema until the migration ran in prod; B11's cleanup PR drops them. Deploy: backend and phone release together, then run the migration once. Old phone builds that read or post comments break.

### B11 plan: quick tasks merge into sessions (draft, 15 December 2026; after B10)

Agreed 15 December 2026: there is no such thing as a quick task any more. Every standalone quick task becomes a session. Sessions gain what quick tasks had: the **Task | Sandbox** switch at the top, the Task tab (prompt, status, priority, labels, schedule, model, base branch, activity) and saving for later (Draft, To do). Nothing else changes in looks or function. Project tasks are left alone.

**Prod today (15 December 2026).** 802 standalone sessions (each with a record since B1). 817 live quick task sessions (owner `task`, no project), 29 deleted. 596 PR rows owned by a quick task (`owner.kind = "task"`). 149 project task sessions (unchanged).

**Today there are two pages at `/sessions/N`** (`sessions/_components/CachedSessionShell.tsx`):
- `owner.kind = "standalone"` → the session page (`SessionDetailClient`): chat and the full sandbox panel, no Task tab.
- `owner.kind = "task"` → the quick task layout (`QuickTaskSessionView` → `QuickTaskDetailShell`, `TaskDetailInline`): Task | Sandbox switch; its Sandbox side lacks linked repos, forks and the review routes.

**After B11, one page.** Every standalone session opens with the Task | Sandbox switch:
- **Task** (`/sessions/N/task`): today's quick task Task tab (`TaskDetailInline`), for every session.
- **Sandbox** (`/sessions/N/<tab>`): today's session page, so former quick tasks gain linked repos, forks and the review routes.
- A session started from "+ New session" opens on Sandbox, as today; one saved for later (Draft, To do) opens on Task, as a quick task does today.

**Data (`dataMigrations:quickTasksToSessions`, safe to re-run).**
- Each quick task session: `owner` `{ kind: "task", taskId }` → `{ kind: "standalone", taskId }`; the record gets `origin: "session"`.
- A quick task with no session yet (Draft or To do never run) gets one, inserted as `insertStandaloneSession` does, with no sandbox.
- Its PR rows move from the task owner to the session owner (as a standalone session's PRs are). `resolvePrOwnerFromBranch` keeps mapping old `eva/task-<id>` branches to that session, so a later push or webhook still finds it.
- After B11, `owner.kind = "task"` means a project task only.

**Code.**
- One helper gives a session's record (`taskId`) whatever its owner; the 56 backend files that branch on `owner.kind === "task"` use it, or the project check, instead of meaning "quick task".
- Writers: creating a quick task (Board, phone, MCP `create_task` without a project, business users) creates a standalone session with its record, as `createSession` does, but saved for later when asked. Running it sends the prompt as its first message (today's task Run).
- Web: the Quick Tasks page goes (`routes/_repo/$owner/$repo/quick-tasks`, `QuickTasksClient`, its list, split pane and bulk bar). `/quick-tasks/N` keeps redirecting to `/sessions/N`; `/quick-tasks` redirects to the Sessions Board. The Board stays and already lists both. `QuickTaskSessionView` goes; its Task tab moves into the session page.
- Phone: `app/quick-task/[taskId].tsx` and `new.tsx` become the session's Task tab and "+ New"; the Quick Tasks section folds into Sessions. The chat screen gets the same Task | Sandbox switch.
- Kept: task runs, schedules, drafts.

**PRs.**
1. **Merge** (backend, web and phone together, with the phone release). Readers accept both owner shapes until the migration ran; writers make the new shape only. Run the migration once after deploy.
2. **Cleanup** (after the migration ran). Remove the old-shape readers and the migration; also drop B10's comment tables and its migration.

**Settle on merge (decided 15 December 2026): Done on merge for every session.** Today's quick task rule (`settleTaskPrs`) applies to all: every PR merged or closed → Done if any merged, else Cancelled; the session retires as a Done quick task does today (sandbox stops, 48h delete). This replaces B9's "a merged session stays live until Mark as Done" and its "PR merged · Mark as Done" bar (`SettledPrBar`, web and phone), which go in this PR. The merge notification stays. Mark as Done stays for sessions with no PR or an open one; a new message still reopens a done session.

**Settle rule changed back (15 December 2026):** a merge no longer marks a standalone session Done. The owner gets the settled inbox item and the "Mark as Done" chip (B9 rule); project tasks still go Done on merge. Shipped in [#1967](https://github.com/vvedantb/eva/pull/1967).

### B12 plan: a mention between people does not run Eva (draft, 15 December 2026; after B11)

PR: [#1961](https://github.com/vvedantb/eva/pull/1961), merged (15 December 2026).

Agreed 15 December 2026: in any chat, a message that @mentions only teammates is a question between people. It starts no Eva turn. The teammate gets an unread mention and an email. One PR, plus a phone release.

**Today (main, c22c878a2):**
- Project coordinator chats already work this way. `routePersonChatMessage` (`_projects/reports.ts`) calls `chatMessageRoute` (`@eva/shared` `chatMessageRoute.ts`): people mentioned and no `@Eva` → `"quiet"`. The row is stored, and `sendSessionChatMessage` returns `"posted"`.
- Reply threads already wake Eva only on `@Eva` (`addReply`, `_sessions/execution.ts`).
- Session and task chats always run Eva, mention or not.
- `notifyChatMentions` already creates the unread `mention` notification for every chat. It stays in Waiting on you until the person posts (`waitsForReply`).
- Jev (`mentionRouting.routeMentions`) sets the urgency: a question → `high` (toast, push, instant email); FYI → `normal` (daily digest email); a passing reference → `low` (no email). If Jev fails, the fallback is `high`.

**Decisions (15 December 2026):**
1. Every chat follows the coordinator rule: standalone sessions, project task chats, the coordinator. People only → quiet. No mention, `@Eva`, or `@Eva` plus people → Eva runs.
2. Email: keep the Jev rule. A question to a teammate emails at once.
3. When Eva next runs, her prompt starts with the people-only messages since her last turn, so "@Eva do what Bob said" works.
4. No composer hint. Same as project chats today.

**Backend:**
- `routePersonChatMessage`: do the quiet check first, for every owner kind. It runs before the open-ask answer and `reopenMergedTask`, so a question to a coworker does not answer Eva's ask or reopen a merged task.
- `sendSessionChatMessage`: move `reopenDoneSession` after the quiet check, so a quiet message does not reopen a Done session.
- Quiet applies only to a person typing. Messages with `systemSender`, `sentViaOrchestrator` or a `coordinatorLink`, and MCP sends by an agent, always run as today.
- Mark quiet rows: add optional `quiet: true` on `messages` (or reuse an existing marker if one fits). The next woken turn collects quiet rows after the last assistant turn: `People said since your last turn:` + `Name: text` lines, capped (about 20 rows / 4,000 characters), mention tokens shown as names. Add it in the turn prompt builder, so it covers session, task and coordinator chats. The coordinator gains it too (same rule everywhere).
- The first message of a new session (create with prompt, Draft → Run) always runs.
- `sessionPrompt.ts` line "Messages between people that @mention someone else are not for you" moves to the shared prompt, because Eva can now see those messages in the people-said block.

**Clients (web and phone):**
- Offer `@Eva` in every chat's mention picker. Web: `ChatBody` passes `mentionEva` for every chat, not only `bubbleChat === "coordinator"`. Phone: `app/chat/[target]/index.tsx` drops the `chat.project !== undefined` gate.
- The `"posted"` send result already shows the row with no turn. Check that the session and task chats show no "Eva is thinking" state and no queued chip for it.
- No new visible control. The only visible change: a people-only message shows as a plain message with no Eva reply after it.

**Edge cases:**
- A mention of a non-member is dropped by `teamMentionRecipients`, so it counts as no mention, and Eva runs. Match `routePersonChatMessage`'s count to the same team filter, not the raw `extractMentionedUserIds`.
- A mention of yourself only → Eva runs (the author is excluded today).
- A message sent while Eva runs: quiet rows skip the queue and show at once. Eva sees them on her next turn.
- An attachment or a preview annotation with a people-only mention stays quiet. The row keeps them.
- An instant-send (steer) with a people-only mention stays quiet.

**Tests:** extend the `chatMessageRoute` test. Add one backend test: a session chat message that mentions a teammate starts no turn, notifies them, and shows in the next turn's prompt.

**Open:** none.

### B13 plan: task activity moves into the chat (draft, 15 December 2026; after B12)

PRs: [#1962](https://github.com/vvedantb/eva/pull/1962) and [#1963](https://github.com/vvedantb/eva/pull/1963), merged and migrated (15 December 2026). Before #1963, run `taskActivityToChat` and `backfillTaskCloseTimes` in prod.

Agreed 15 December 2026: the chat is the one record for everything. Task field changes become event rows in the task's session chat. The Activity list on the Task tab and the `taskActivity` table go. Two PRs: the move (with a migration), then a small draft PR that drops the table after the migration has run.

**Today (main):**
- `logTaskActivity` (`taskActivity.ts`) writes `taskActivity` rows. They hold field, old and new value, actor and time, and edits of the same field by the same person within a short window are merged (`shouldCoalesceTaskActivity`).
- Callers: `_agentTasks/updateTask.ts` (person edits), `mutations.ts`, `reopen.ts` and `settle.ts` (PR merged or closed).
- The Task tab shows it through `buildTaskTimeline` and `describeTaskActivity` (`@eva/shared/taskDetail`): web `ActivityTimeline`, phone `TaskActivity`.
- Prod (15 December 2026): 1,493 rows on 670 tasks. Person edits: status 776, description 85, tags 73, assignee 62, model 45, title 23, priority 17, base branch 7. Automatic: PR 349, status 56. In the last 30 days: 364.

**Decisions (15 December 2026):**
1. Look: a thin, muted event line between messages, like GitHub's PR timeline: "Vedant changed status To do → In progress · 2m". Consecutive events fold into one line ("3 changes"), which expands.
2. Which events: person edits, and the PR result ("PR merged → Done", "PR closed → Cancelled"). Automatic status changes caused by a run are not shown, because the chat already shows the run.
3. Eva does not see events in her prompt.
4. Migrate, then delete: one migration copies existing rows into each task's chat. Then the Activity section and the table go. Drafts with no chat lose their history (title and description edits only).

**Backend (PR 1):**
- Add an optional `taskEvent` field on `messages`: `{ field, oldValue?, newValue?, auto?: true }`. Roles stay `user | assistant`, so the row has to be excluded wherever chat rows are counted or read as conversation:
  - the agent prompt and history;
  - `peopleSaidBlock` turn anchors;
  - unread counts and chat previews;
  - the thread root lookup (`findPromptMessage`);
  - search;
  - notifications.
- `logTaskActivity` → `logTaskEvent`: it writes the row into the task's main chat (`findWorkSession` + `findMainChat`, no new session). Callers pass an explicit `source: "person" | "auto"`. Run-caused status flips pass `auto` and are not written. A PR result is written with no actor.
- Merging: same rule as today (same field, same person, within the window → patch the last event row). This applies only when that event row is still the newest row in the chat.
- Readers of the table move to the chat rows. `_agentTasks/closeTimes.ts` uses it only in the `backfillTaskCloseTimes` migration; if that has run, delete the backfill.
- Migration `dataMigrations:taskActivityToChat`: for each `taskActivity` row whose task has a chat, insert an event row with `timestamp = createdAt`, then mark the source row. It is safe to re-run. Rows of tasks with no chat are skipped. The chat's list order is `_creationTime`, so events show at the end of old chats unless the renderer orders event rows by `timestamp`: sort chat rows by `timestamp` where events are mixed in, or insert events through the same back-dated ordering the chat uses.
- Remove `taskActivity.listByTask` and the timeline builders.

**Clients (PR 1, web and phone):**
- A new event row renderer in the shared chat list (`ChatMessage`, and the phone chat list). `describeTaskActivity` moves to a shared `describeTaskEvent`.
- Fold consecutive events client-side.
- Remove `ActivityTimeline` (web) and `TaskActivity` (phone) from the Task tab. Subscribers stay.

**PR 2 (draft):** after the migration has run, drop the `taskActivity` table, the migration and its marker field.

**Open:** none.

### B14 plan: drop `agentTasks`; sessions are the work (draft, 19 December 2026; next)

PR 1: [#2215](https://github.com/vvedantb/eva/pull/2215), merged 19 December 2026. Next: run `tasksIntoSessions` in prod, then PR 2 (draft cleanup). The old orchestrator `create_session` is now `launch_session`.

Agreed 17 to 19 December 2026: the core is projects, sessions and the chat. A project groups sessions. A session is every piece of work: standalone sessions, project tasks and Drafts. `agentTasks` goes. B2 (three statuses) stays a separate step after this one.

**Today (main, 19 December 2026):**
- Each piece of work is two rows:
  - an `agentTasks` record: title, prompt, status, priority, tags, schedule, project;
  - a `sessions` runtime row: sandbox, branch, preview, chat.
- They are linked by `sessions.owner`:
  - `{ kind: "standalone", taskId }`: 1,655 live rows;
  - `{ kind: "task", taskId }`: project tasks, 496 live rows;
  - `{ kind: "project", projectId }`: one coordinator chat per project.
- Other prod counts: 21 live Drafts and 29 deleted rows (`archivedAt`). There are 2 rows with no project and no session origin.
- Footprint:
  - about 126 backend files and 55 web, phone and shared files (`api.agentTasks.*`);
  - 8 indexes;
  - task ids in `pullRequests.owner`, `taskSubscribers`, `taskRuns`, `agentTaskRunSummaries`, `routedMessages`, `githubWebhookEvents`, `messages` and `sessionChats`;
  - also in chat sources (`docs`, `artifacts`, `chatLogEntries`), `projectTaskReports`, `projectTaskBatches`, `projectCoordinatorWakes`, `sessionProposals`, `automationRuns`, `previewToolCalls`, background agent entries, chat daemon entities, and `chatTarget` strings in notifications.

**Decisions (19 December 2026):**
1. B2 stays separate. The seven statuses are copied as they are.
2. Project tasks show only inside their project. The Sessions list and Board show sessions with no `projectId`.
3. One number for all work: the session number. A project task's link becomes `/projects/P/<session number>`, and old `/projects/P/<task number>` links redirect.
4. Every piece of work has a session row from the start, with status closed and no sandbox until it runs. `ensureWorkSession`, `findWorkSession` and the `by_owner_task` lookup go.
5. The MCP tools are renamed to session terms: `create_session`, `start_session`, `update_session`, `merge_session_into` and the rest. The coordinator prompt and tool descriptions change with them.
6. A saved Draft is a session with status Draft. Composer autosaves stay in `drafts`.
7. Deleted task rows are copied as deleted sessions (`deletedAt`).
8. Two PRs, as for B11: PR 1 does the move, then a draft PR 2 cleans up after the migration has run.

**New shape of `sessions`:**
- `projectId?`. This replaces `owner`. Coordinator chats keep a marker: `coordinatorOf?: projectId`.
- Record fields move over from `agentTasks`:
  - `description`, `attachmentStorageIds`, `tags`, `priority`;
  - `linkedRepoIds` (`sessionRepos` already holds the live list, so check whether this one is needed);
  - `origin`, `run` (schedule and run state);
  - `shippedAt` and `closedAt`;
  - the coordinator fields: `approvedAt`, `handedToCoordinatorAt`, `mergedIntoSessionId`, `coordinatorRetries`, `phaseLabel`.
- The record status needs a new name. `sessions.status` is already the sandbox state, so the record status becomes `workStatus`, with the same seven values. B2 later narrows it to three.
- Shared fields keep the session's value, because it is the one that runs: `title`, `branchName`, `baseBranch`, `repoId`, `createdBy`, `updatedAt`. The task's `title` wins when the two differ, because people edit the title on the Task tab.
- Indexes: the Board and project lists need `by_repo_project_workStatus_deleted_updatedAt` and the creator variants, copied from the 8 task indexes. `by_owner_task` and `by_owner_project` go.
- Write conflicts: record edits and turn updates now hit the same row. Writers patch only their own fields, and the turn hot path does no read-modify-write of record fields.

**PR 1 (the move):**
- Schema: add the new session fields and indexes. Keep `agentTasks` and `owner` readable until the migration has run.
- Migration `dataMigrations:tasksIntoSessions`. It is safe to re-run: each task row gets `movedToSessionId`. For each `agentTasks` row:
  - find its session, or insert one with no sandbox;
  - copy the record fields;
  - set `projectId`;
  - deleted tasks get `deletedAt`.
- Then a second pass re-points every task-id foreign key above to the session id:
  - `pullRequests` with owner `{ kind: "task" }` become `{ kind: "session" }`;
  - notifications get `chatTarget` rewritten;
  - subscribers, runs and run summaries, reports, batches, wakes, proposals and chat sources are re-pointed.
- Readers: a session's record now comes from the session row. Readers fall back to the task row for sessions not yet migrated. Keep that fallback in one helper (the current `loadSessionTask`), so PR 2 can delete it in one place.
- Writers write only the session row. This covers:
  - create, Draft save and Run;
  - update, status and schedule;
  - settle on merge (`settleTaskPrs` becomes `settleSessionPrs`, project only, keeping #1967's rule);
  - add to project and leave project (now just setting `projectId`);
  - coordinator create, start, merge and retry;
  - automation findings and session proposals.
- PR ownership: always `{ kind: "session" }`. `taskPrOwner` goes. Project progress and auto-Done read session rows.
- MCP: rename the tools and their arguments to session ids or numbers, and update the coordinator prompt (`_sessions/sessionPrompt.ts`) and tool descriptions. Agents mid-run on old prompts will call missing tools until their next turn.
- Web and phone:
  - `api.agentTasks.*` moves to `api.sessions.*`: the Task tab, Board, project task list, Drafts, attachments, scheduling and bulk actions;
  - project task routes use the session number, and `/projects/P/<old task number>` redirects through a lookup kept until PR 2;
  - shared code in `@eva/shared`, including `taskMeta` and `taskDetail`.
- Tests: the migration (copy, re-point, re-run), a project task created as a session with no sandbox, settle on merge for project sessions only, and the old-link redirect.
- Changelog with the prod order.

**Prod order:**
1. Deploy PR 1 with the phone release.
2. Run `dataMigrations:tasksIntoSessions` and wait until it finishes.
3. Check in the dashboard that no `agentTasks` row is without `movedToSessionId` and no PR row has `{ kind: "task" }`.
4. Merge and deploy PR 2.

**PR 2 (draft cleanup):**
- Drop `agentTasks`, `sessions.owner`, the old owner kinds and `by_owner_*`.
- Drop the reader fallback, the migration and `movedToSessionId`.
- Rename leftover "task" modules (`_agentTasks/`) where they now hold session code.

**Risks:**
- This is the largest change so far: about 180 files and every foreign key. It needs a careful review and a walkthrough before PR 2.
- Old phone builds break at deploy.
- Agents mid-run on old prompts lose the old tool names until their next turn.
- The new indexes backfill on `sessions` at deploy.

**Decided 19 December 2026 (second round):**
- Old `/projects/P/<task number>` links work forever: each project session keeps `legacyTaskNumber`, and the route redirects through an index on it. PR 2 keeps this.
- The MCP rename has no aliases. Deploy at a quiet time. An agent mid-run that calls an old name gets "unknown tool" and has the new names on its next turn.
- Build now, in parallel with the B10 to B13 walkthrough.

**Open:** is `linkedRepoIds` still needed now that `sessionRepos` holds a session's repos? To check while building.

### B2 plan: three statuses, review by mention, one "Needs you" (draft, 10 December 2026)

Agreed 10 December 2026: statuses are **To do, In progress, Done** (plus the hidden Draft). No Code review, Business review or Cancelled; no Code Reviewer field (`agentTasks.assignedTo`). A review is a mention. "Needs you" is one signal. PRs are built before the business walkthrough; the walkthrough checks the result.

**Prod today (10 December 2026, not deleted).** 1,950 task records. Cancelled 578 (234 sessions, 149 quick tasks, 195 project tasks). Code review 76, Business review 7. `assignedTo` set on 67, of which 4 are open. In the last 30 days: 4 `task_assigned` and 4 `status_changed` notifications. Projects have no Cancelled (Done is `completedAt`), so projects do not change.

**What replaces each old status's behaviour.**
- **Code review → PR ready.** Entering `code_review` marks the PR ready and writes its description (`_agentTasks/mutations.ts:169-211`, `selectPrLifecycleTransition`). Send for Review does this instead: it already opens or un-drafts the PR (`github.createSessionPr`). It also writes the description.
- **Business review → nothing new.** A successful run set it (`_agentTasks/taskRunStatus.ts:198-201`). The task now stays In progress; the existing `task_complete` notification (136 in 30 days) already tells the creator. A failed run still goes back to To do.
- **Cancelled → Done.** Done without a merged PR is what Cancelled meant; the PR badge shows Closed or none.
  - `settleTaskPrs` (`_agentTasks/settle.ts`): every PR closed unmerged → Done.
  - The coordinator's `mergeHandedTask` (`_projects/scheduler.ts:375`) → Done.
  - `cancelScheduledProjectTask` (`_projects/scheduledTasks.ts:29`): see open questions.
  - `finishedSessionTaskStatus` and `liveSessionTaskStatus` (`_sessions/sessionTask.ts`) collapse to Done and In progress.
- **Cancel closes PRs → gone.** Un-cancel reopening them goes too. `applyPrLifecycleTransition` keeps only ready/draft for Send for Review. `closeTaskReports` runs on Done.
- **Edit lock.** The prompt is editable in Draft, To do and Business review (`packages/shared/src/taskDetail.ts`). New rule: editable when no run is running.
- **Preview gate.** `_agentTasks/previewGate.ts` and `ownedSandboxRules.ts` read the review statuses. New rule: the task has a branch.
- **Derived "In review" stays a display stage.** `projectTaskStage` (`packages/shared/src/projectStatus.ts`) shows In review while a PR is open. That is the PR, not a stored status. Its `cancelled` stage becomes Done.
- **Metrics.** Ship rate (`analytics.ts`) becomes Done with a merged PR ÷ Done. `taskClosed` (`_agentTasks/closeTimes.ts`) becomes Done or deleted. Project progress (`computeTaskProgress`, `projectProgressSegments`) counts To do, In progress, Done and merged.

**Review by mention (replaces `assignedTo`).**
- Send for Review gets a person picker (web and phone). Sending posts "@Priya can you review this?" in the chat. The mention notification carries `review: true`.
- An unread review mention is the review request. It already waits until Priya replies or presses Done (`waitsForReply`). The daily reminder already raises unread mentions after 3 days (`_notifications/reminders.ts`), so its separate review pass, which reads `assignedTo`, goes.
- B6 later lets Eva read the same intent from a plain message.
- Removed: `assignedTo` (`updateTask`, `createTask`, drafts, queries), `task_assigned` (four producers, routing, appearance), the assignee filter (`quickTaskFilters`, `listPage`, `search-params`), the reviewer pickers and chips (web `ReviewerSelectField`, `AssigneeSelector`, `AssignTasksModal`, card menu; phone `ReviewerChip`, quick task pages, bulk bar).

**One "Needs you".**
- Inbox: "Holding up work" and "Waiting on you" become one **Needs you** group (`packages/shared/src/inbox.ts`); "New since you looked" stays.
- Sidebar and cards: the Needs you group and badge show a session when Eva waits for your answer (`isAwaitingAnswer`) or you have an unread mention or review mention in it. One read of your unread waiting notifications per list, not per row.
- `collectNeedsYou` (`needsYou.ts`) drops its status-based "review" rows (quick tasks in a review status with an open PR); a review mention replaces them.
- Filters: "Needs me" and "Waiting on review" (an unread review mention exists).

**Migration (`dataMigrations:b2Statuses`, safe to re-run).**
- Code review and Business review → In progress. Cancelled → Done. Close times stay.
- An open task with `assignedTo` and an open PR gets a review mention notification for that person (4 in prod); then `assignedTo` is cleared on all 67.
- Remove `task_assigned` notification rows, or keep them readable until the type goes in PR 4.

**PRs (deploy in order).**
1. **Statuses.** One reader helper maps old values (Code review, Business review → In progress; Cancelled → Done) so every screen shows three statuses before the data moves. Every writer above moves to the new rules. Pickers, columns, filters, labels, colours, MCP text (`mcp/entityTools.ts`) and the phone follow. The migration's status part.
2. **Review by mention.** The Send for Review picker, `review: true` mentions, the reminder change, and removing the Code Reviewer UI on web and phone. The migration's `assignedTo` part.
3. **One Needs you.** Inbox group, sidebar group and badge, filters.
4. **Narrow** (with the phone release, after the migration ran). Drop `code_review`, `business_review` and `cancelled` from `ALL_TASK_STATUSES`, the reader helper, `assignedTo`, `task_assigned`, and the dead `PROJECT_PHASES`. Old phone builds that set those statuses or a reviewer break here.

No index changes: the `status` indexes keep working with fewer values.

**Open questions.**
1. A cancelled schedule on a project task that never ran (`cancelScheduledProjectTask`, also run when a project is marked Done): Done, or delete the task? Recommended: delete, as it never started.
2. Does Send for Review require a person, or can it go to "the team" with no one named, as today ("Sent to the team for review")? Recommended: optional; with no one named there is no Needs you entry.

### B9 plan: Mark done replaces auto-archive (shipped in #1837, 8 December 2026)

Agreed 7 December 2026: a developer session finishes only when someone marks it done. No auto-archive, no "Disable auto-archive" flag, no Finished group.

**Rules.**
- **Mark done** (the session menu's Archive, renamed; web and phone) archives the session and sets its card: Done when a PR merged or is still open, Cancelled when it has no PR or its PRs closed unmerged. An open PR stays open. Undo in the toast reverses it.
- A merged session keeps its sandbox until someone marks it done. The idle pause still stops an idle sandbox; Mark done starts the 48-hour delete, as archive does today.
- When every PR of a live session is merged or closed, its chat shows a "PR merged · Mark done" bar. The row shows nothing extra.
- Reopen: sending a message to a done session reopens it (live again, card In progress). A done session is no longer read-only. The Board and search still open it.
- Quick tasks keep their automatic Done on merge until everyone works in sessions; this plan changes developer sessions only.

**Steps (one PR).**
1. Backend: `reconcileSessionArchiveState` (`_sessions/prArchive.ts`) stops archiving and unarchiving on PR changes, and the "PR merged, session archived" notification goes. Remove `disableAutoArchive` (`ownerDisabledAutoArchive`, the flag, its setting); task sessions then always retire on Done or Cancelled.
2. `markSessionDone` replaces the session archive mutation's status rule: `archivedSessionTaskStatus` becomes Cancelled only for no PR or closed-unmerged.
3. Sessions list, web and phone: remove the Finished group (`FinishedSessionsGroup`, `sessions.listFinished`, `useFinishedSessions`). A live session whose PR merged or closed groups as Idle; the "finished" list status goes.
4. Chat: the Mark done bar; `getSessionReadOnlyMessage` stops blocking done sessions, and the first message unarchives (as `holdFinishedTaskSession` does for tasks, but it stays live).
5. Migration: unset `disableAutoArchive` on every user. Archived sessions are already done; the 8 live merged sessions in prod stay live.

**Shipped in #1837.** The merge notification stays, without "archived": it asks the owner to mark the session done (agreed 7 December 2026). The label is "Mark as Done", as on projects. `sessions.unarchive` became `sessions.reopen`. Migration after the backend deploy: `dataMigrations:dropDisableAutoArchive`.

## Part 3. Multi-repo, the rest

Project tasks can already target any repo the user can access, and one task can open PRs in several repos (#1519). Checked 7 December 2026:
- Done: one task edits several repos in one sandbox (`linkedRepos` on a project task, `_projects/batches.ts`).
- Done: a sandbox reads the user's other repos with a scoped token (`_githubRepos/sandboxRead.ts`).
- Dropped 7 December 2026: detecting that a merged change is deployed. Part 3 is done.

(Adopting grouped sessions or sessions with linked repos is now phase 8.)

## Part 4. Later (not needed yet)

Closed 7 December 2026:
- Eva picks a model per task: done (`model` in `_projects/batches.ts`). Every model stays allowed; no model on the card, no automatic retry (the coordinator decides), stats later.
- Project goal: dropped.
- Schedules Eva sets herself: moved to another project.
- Filters and labels on the project Tasks list: dropped.

### Candidates, not agreed
- A spend cap for each project, only if usage shows a need.
- Automations as project triggers (Slack, schedule, PR events).
