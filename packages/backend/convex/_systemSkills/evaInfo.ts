import {
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_ATTACHMENT_BYTES,
  SANDBOX_PROVIDER_OPTIONS,
  SANDBOX_SIZE_OPTIONS,
  repoBasePath,
} from "@eva/shared";
import { MAX_ENABLED_ROUTINES } from "@eva/shared/projectRoutines";
import { SYSTEM_AUTOMATIONS } from "../_automations/systemAutomations";
import { IDLE_PAUSE_DEFAULTS } from "../_sandbox/idlePolicy";
import {
  AI_MODEL_OPTIONS,
  AI_PROVIDERS,
  PROVIDER_LABELS,
} from "../_validators/aiModels";
import {
  SHORTCUT_SECTIONS,
  shortcutDef,
  type ShortcutId,
} from "../_validators/shortcuts";
import type { SystemSkillHydration } from "./registry";

const BYTES_PER_MB = 1024 * 1024;

function modelLines(): string {
  return AI_PROVIDERS.map((provider) => {
    const labels = AI_MODEL_OPTIONS.filter(
      (option) => option.provider === provider,
    ).map((option) => option.label);
    return `- ${PROVIDER_LABELS[provider]}: ${labels.join(", ")}`;
  }).join("\n");
}

function shortcutLine(id: ShortcutId): string {
  const { name, defaultHotkey, description } = shortcutDef(id);
  return `- ${name}: \`${defaultHotkey}\`. ${description}`;
}

function shortcutLines(): string {
  return SHORTCUT_SECTIONS.map(
    ({ group, ids }) => `${group}:\n${ids.map(shortcutLine).join("\n")}`,
  ).join("\n\n");
}

function systemAutomationLines(): string {
  return SYSTEM_AUTOMATIONS.map(
    ({ title, blurb }) => `- ${title}: ${blurb}`,
  ).join("\n");
}

export function buildEvaInfoContent(hydration: SystemSkillHydration): string {
  const repoPath = repoBasePath(hydration);
  const appSettings = `${repoPath}/settings`;
  const sandboxSizes = SANDBOX_SIZE_OPTIONS.map(({ label }) => label).join(
    ", ",
  );
  const sandboxProviders = SANDBOX_PROVIDER_OPTIONS.map(
    ({ label }) => label,
  ).join(" or ");

  return `# eva-info

Answer the user's question about Eva, the platform this chat runs in. This page is the guide to Eva. It is not about the code in the user's repo.

## How to answer
1. Find the section below that covers the question. Answer only what was asked, in plain words. Do not paste this guide.
2. Say where to click, and link the page as a markdown link to its Eva path, for example [Accounts](/settings/accounts). Paths below are ready to use for this app (${hydration.owner}/${hydration.name}).
3. For a question about the user's own setup ("why did my automation not run?", "is my key set?"), look it up with the eva MCP tools before you answer: \`get_chat_context\`, \`list_env_vars\` (names only), \`list_automations\`, \`get_automation_runs\`, \`list_routines\`, \`get_agent_state\`, \`get_dev_server_logs\`.
4. When this guide and the tools do not cover the question, say that you do not know. Point to the closest page, or to [What's new](/whats-new) for recent changes. Use "Show older updates" below the latest five reports to read earlier weeks. Never invent a button, setting, limit or price.
5. If the user reports a bug or asks for a missing feature, offer to send it with \`submit_feedback\`.

Do not edit files, commit, or change a setting to answer a question. If the user then asks you to do the thing, do it as a normal request.

## What Eva is
Eva runs coding agents in cloud sandboxes against GitHub repos. Each sandbox holds a clone of the repo, its dependencies, a dev server and a browser. The agent changes code on its own branch, and Eva opens a pull request (PR) for review. Work runs remotely, so it continues when the user closes the tab. Several chats can run at the same time.

- Codebase: a connected GitHub repo. In a monorepo, each app is its own entry with its own settings.
- Session: one piece of work, with one chat, one sandbox and one branch. It can hold several PRs.
- Project: a larger goal. Eva acts as coordinator, splits the work into sessions (its tasks) and tracks them.
- Quick task: the old name for a session saved to the board. Old quick task links open the session.
- Turn: one run of the agent, from a message to the end of the reply.
- Draft: a saved idea that has not run.

Which to use:
- One change, a bug fix or a question: a session.
- Several PRs or a feature with many parts: a project.
- Work that repeats in one chat: a routine. Work that repeats for the whole codebase: an automation.
- Work in several repos, or several agents to track: Manager Ave.

## Get started
1. On [Home](/home), connect GitHub and install the Eva GitHub App on the repos.
2. Add the codebase. For a monorepo, pick the apps to add.
3. Add an AI account in [Accounts](/settings/accounts), or have a team owner add a team credential.
4. Add the app's keys in [Secrets](${appSettings}/secrets/repo).
5. Run \`/eva-setup\` in a session. It writes \`.eva/config.json\` with the install, start and seed commands, and proves that the app starts. The file takes effect after its PR merges to the default branch.
6. Build a snapshot in [Snapshots](${appSettings}/snapshots) so sandboxes start faster.

A repo that does not appear is usually one the Eva GitHub App cannot access. Change its access on GitHub, then come back to Home. A codebase can also be hidden under Visible Codebases on Home.

## Sessions
Select New (or press the New shortcut), pick the app, write the prompt, then choose:
- Run now: starts the session and opens its chat.
- Save for later: files it in the user's own To Do without a run. It is not on the board until the user adds it. Open it to edit the prompt and files in the pending card in its chat, then select Start. A message sent there also starts it, with the prompt and that message.
- Schedule: starts it at a set time. The More chip holds Schedule, Priority, Tags and Project.

Link more codebases in the app picker when one change must land in several repos. Each repo gets its own PR.

The Work sidebar lists sessions and projects together. Needs you, Unread, Working (Eva runs a turn) and Awake (the sandbox is on) mix both. To Do holds the user's personal sessions that have not started; one added to the board shows there instead. A scheduled one shows its start time. The rest sit under Projects and Sessions. Select a section heading to collapse or open it; a collapsed heading shows its row count. A folder marks a project. Sessions in a project show only in that project. The sidebar shows the user's own work; "Show everyone's work" in the options menu adds the team's, on the board or not, except unstarted sessions and chats on a teammate's computer. The options menu can group by app. On the phone this is the Work tab. Board and Timeline are at the top. The [board](/board) shows projects and sessions together by status: To Do, In Progress, In Review and Done. Projects come first in each column. A column with both has Projects and Sessions headings; select one to fold it. The board is the team's work. New work is personal at first, sessions and projects alike: it shows only in the sidebar of the person who started it. It joins the board when a teammate is mentioned in it, or when that person selects Add to Board, above the message box or in its right-click menu. A PR does not add it. A session marked as Done always joins the board and cannot be removed while it is Done. Remove from Board, in the menu of the board card or the sidebar row, takes it off again; it stays in that person's sidebar. A project's lead can do both too, and a team owner or an Eva admin can do both for anyone's work; teammates then find it only with Show everyone's work or a link, not in search. A mention in a project's session adds the project. A session in a project follows the project, and keeps the project's place when it leaves it. Saved and scheduled sessions are personal too. Sessions that an automation creates or that come from a Linear import go on the board at once. Personal work is not private: anyone with access to the codebase can open its link. In Options, Show limits the board to projects or sessions. Drag a session to change its status. A project's status follows its sessions, so drag it only into Done, or out of Done to reopen it. A session is In Review while a mentioned teammate owes a reply; that column groups cards by who they wait on; select a group heading to fold it.

A merged PR does not close a session. Select "Mark as Done" when finished. A new message to Eva reopens a Done session. After a PR merges, the next turn starts a fresh branch and a new PR.

No page lists deleted chats, but the link of one still opens it, read-only. In place of the message box it shows until when its files stay, and Restore, which brings the chat back. After that time, Restore still works, and the next message continues from the pushed branch.

## Chat
- \`/\` picks a skill, \`@\` picks a teammate or Eva, \`#\` picks data: documents, sessions and projects.
- A message that mentions only teammates is a note between people. Eva does not run, but reads it on her next turn. Add @Eva to get an answer.
- When a teammate mentions you to ask for something, a card shows above the message box with Reply and Dismiss, and the request is in your Inbox. It stays until you send a reply to it, mention the person who asked, or dismiss it. A mention that asks for nothing shows no card.
- Attach up to ${MAX_CHAT_ATTACHMENTS} files per message, ${MAX_CHAT_ATTACHMENT_BYTES / BYTES_PER_MB} MB each.
- A message sent while Eva works waits in the queue. From the queue, the user can edit it or send it at once to redirect the running turn. With the Messaging-style chat [experimental feature](/settings/experimental) on, there is no queue: messages show as sent at once, Claude and Codex read them during the turn, and a message marked Waiting (another model, or one with files) runs next. Eva's updates then show as messages with three dots until it finishes, and its steps open from Worked for. Stop still works. At a usage limit, messages still queue.
- When a message uses another model, reasoning level, Fast mode, 1M context, thinking setting or AI account than the one before it, a status line above it shows the change, for example "Reasoning changed from Medium to High". Simpler chat activity hides these lines.\n- The chat also shows a line when a PR is opened, merged, closed or reopened.
- When Claude compacts a long chat, the reply shows a Context compacted line with the size before and after. Project chats do not show it.
- The message menu (right-click, or long press on the phone) has Reply, Reply in thread, Copy link and Fork from here. Reply quotes the message above the message box and the answer stays in the main chat. A message replies to one message: a second Reply replaces the first. To quote several passages, select text in Eva's messages and press Cite. Fork starts a new chat with the transcript up to that message.
- Hover a message on the web for three buttons: Add reaction, Reply and Message actions. An Eva reply also has Good reply and Bad reply (thumbs) first; touch screens have them in the long-press menu instead. A "Message from" or update line shows none; right-click it instead. Reactions are 👍 ✅ ❌ ❤️ 🎉 👀; they are also the top row of the right-click or long-press menu. Reactions show under the message; click one to add or remove your own. Hover one, or press and hold it on the phone, to see who reacted. Eva can react to people's messages too. When Eva's latest message ends with a yes/no question, ✅ or ❌ on it answers "Yes" or "No" and starts her. No other reaction starts Eva, and none notifies anyone.
- \`/goal <text>\` makes Claude keep working until the goal is met. \`/goal clear\` removes it. \`/compact\` summarises a long chat to free up context.
- Stash saves the current draft for later.
- The Log in the Documents tab lists the decisions, findings and changes of the chat. Use it to catch up.
- When Eva needs a secret, she shows a card. Paste the value there, never in a message.
- When you paste a key into a message, Eva asks before it goes in. Save securely keeps it in the codebase's [Secrets](${appSettings}/secrets/repo) under the name you choose, and the message shows only \`$NAME\`. Paste as text leaves it in the message. She knows common key formats and lines such as \`AWS_SECRET_ACCESS_KEY=…\`, not other passwords. Chats with Manager Ave, and comments written inside a preview page, do not have this check.

## Sandbox
The sandbox is the machine behind a chat, in the cloud unless the user picked their own computer. Eva calls it awake or asleep.
- Hover a session or project in the sidebar, or a session on the board, to see its machine: the computer's name, or Cloud and the provider. In the web sidebar and session tabs, that card also shows the app's logo and name. On the phone it is under Properties.
- A message wakes it. "Wake up Eva" and "Put Eva to sleep" do it by hand.
- By default it sleeps when nobody uses it: at least ${IDLE_PAUSE_DEFAULTS.afterAgentMinutes} minutes after the agent finishes and ${IDLE_PAUSE_DEFAULTS.afterInteractionMinutes} minutes after the last interaction. It stays awake while the agent works or someone is active with a sandbox tab open, such as Preview or Browser. Reading the chat with the panel closed does not keep it awake.
- Files survive sleep. Running processes do not, so the dev server starts again on wake.
- An Eva admin sets the idle times and an optional daily stop in [Sandboxes](/settings/sandboxes). [Sandbox status](/settings/sandbox-status) lists what is awake. A chat on the user's own computer shows the computer's name there.
- Sizes: ${sandboxSizes}. Change the size in [Repository](${appSettings}/config). It applies to new sandboxes.
- Provider: the service that runs the app's sandboxes. Choose ${sandboxProviders} in [Repository](${appSettings}/config). It applies to new sandboxes, and existing chats stay on the provider they started on. A change rebuilds the snapshot; until that build ends, new sandboxes start more slowly. Agent37 needs \`AGENT37_API_KEY\` and boat needs \`BOAT_API_KEY\` on the app or its team in environment variables.

### Your own computers
A chat can run on the user's own computer instead of in the cloud.
- Add one in [Computers](/settings/computers): select Add computer, then paste the command it shows into PowerShell (Windows) or a terminal (macOS, Linux) on that computer. The command installs what is missing, gives the computer its own name and shows each step in Eva until the row says Online. The first set-up takes some minutes. Windows may ask for permission and may need one restart. The set-up asks before it restarts, and the user can restart later, within a day; it continues after sign-in. On a Mac, install Docker Desktop when the set-up opens its page. The command works for one day. One computer can be linked to several Evas (for example a company's and a personal one): run the command of each. They share the computer's memory, but not their chats.
- To use it, pick the computer in the New dialog, in the chip that says Cloud. The chip shows once a computer is added. An offline or full computer is greyed out. To start each new chat there, open the computer's menu in [Computers](/settings/computers) and select Make default. While that computer is offline or full, new chats start in the cloud.
- With two or more computers, the chip also has Any of my computers: Eva starts the chat on the online computer with the least load. To make that the default, turn on Start new chats on any of my computers in [Computers](/settings/computers). When no computer has room, it is greyed out and new chats start in the cloud. A chat never moves to another computer after its start.
- An agent in any chat, and Manager Ave, can start a chat on the user's computer when the user asks: "start a chat on Old laptop that …". It can also follow and message the chats there. When a teammate asks in the user's chat, the agent cannot do that. No agent can start or message a chat that works on the computer itself.
- An agent can also work on the computer itself instead of on an app, for example to free disk space, to find out why the computer is slow, or to install a program. In the New dialog, open the app selector and pick the computer under Computers. The agent then does everything there that the user can do: in PowerShell on Windows, without administrator rights, and in a shell on Linux, where nothing stops it from becoming root. It can read all of the user's files, and there is no undo. Eva tells it to ask before it deletes or changes something that the user did not name. Only the user in person can start such a chat and write in it. For other agents and Manager Ave it does not exist. Stop ends the agent, but a command that already runs on the computer can go on until it ends. The chat has no repo, branch, pull request, preview or schedule. The sidebar shows it under the computer's name, with a laptop icon. Eva tests each computer first and lists only one that can do this. A Mac cannot. A Windows computer that was added before this feature comes into the list when no chat is awake there, because its Linux then starts again by itself.
- Only the user can open their Manager Ave.
- A computer is full when a new chat would leave less than 3 GB of its memory for a build. Eva counts at least 2 GB for each awake chat, also for a quiet one. A chat has no fixed size there: it can use all processors but one, and 80% of the memory, while the others are quiet. When several chats work, each gets the same time on the processors. A chat that sleeps uses none. The app's sandbox size counts only in the cloud. A computer without awake chats takes its first chat at any size. To make room, stop a chat under "sandboxes running", or wait until quiet chats sleep.
- [Computers](/settings/computers) shows for each computer: its status, CPU, RAM, the disk space that Docker uses, and its prepared apps. An offline one shows when it was last seen. eva-runner is the program that connects it; its version shows only while an update waits or after one failed. On Windows and macOS the CPU and RAM are those of the Linux that Docker runs in, not of the whole computer. Click "sandboxes running" to open or stop a chat. A chat can stop only when its agent is not working. eva-runner updates itself when no command runs. "Update failed" means that a new version did not work there and the last good one runs.
- The chat stays on that computer. Only its owner can see or open the chat, and it cannot join a project or a schedule. Once marked Done, it shows in the board's Done column, for its owner only.
- The agent works on a new clone in the chat's own container, never on the user's own files. To give it work that is only on the computer, push a branch and choose it as the base branch.
- A chat for an app that runs on a computer uses the AI account chosen in Eva, and gets the app's environment variables. It can reach the computer's local network, but not another chat. Docker works in such a chat as in the cloud, for example for Supabase or Docker Compose. It has no rights on the computer and cannot see the computer's other containers. For this, a chat can use more functions of the Linux kernel than a usual container. On a Linux computer that is the computer's own kernel, so keep its updates on. On Windows and macOS it is that of a separate Linux. Eva tests each computer first: where a chat could reach the computer in this way, its chats run without Docker. If \`docker\` cannot connect in a chat on a computer that was added before this feature, restart a Windows computer, or remove and add a Linux computer again, and then start a new chat. Limits that a container sets for itself, such as its memory, have no effect: the limit of the chat counts. Previews and the terminal go through free Cloudflare tunnels. Their addresses change when the computer restarts, and Cloudflare refuses new ones for some minutes when many are opened in a short time.
- The first chat of an app on a computer waits while the computer prepares the app: it clones it, installs its packages and loads its data. This takes as long as a snapshot build in the cloud, often 10 to 20 minutes, and the chat says so. Its message runs by itself afterwards. Later chats start from that copy at once. An app without \`seed\` commands does not wait: its first chat clones, and the computer prepares the copy while no agent works there. When the preparation fails, the chat starts without the copy. The computer prepares the app again after a week, after a day when the copy lacks something, and after a change to the app's build or seed commands. The copy takes some GB of the computer's disk, stays on that computer, and goes away after a month without new chats. [Computers](/settings/computers) shows it under Prepared apps, with the reason when it failed. As in the cloud, the \`seed\` commands of \`.eva/config.json\` load the app's data into that copy. So the data, and the secrets that these commands use, are on that computer, and its owner can read them. The copy also keeps the containers, images and volumes that these commands made in Docker. A \`start\` command that fails there gets two more tries, a minute apart. When a \`seed\` command fails, the copy has no data, and Prepared apps says so. After the first command that failed it shows the error, when that is a known one, for example "no space left on device". Eva does not store other text from the log, because it can hold the app's data. The full log is \`/tmp/seedrun.log\` in a new chat on that computer: ask its agent why the command failed. After each preparation, on the computer and in the cloud, Eva compares the two copies: the tools, the running containers, and the number of rows in each Postgres and local Convex table. Prepared apps names a difference, for example "not the same as in the cloud: no data in orders". It compares only copies made with the same commands, at most two weeks apart, and it does not read the rows. An app that limits which hosts its sandboxes can reach cannot use a computer.
- To free disk space, delete a chat or mark it done. The computer deletes the chat's files 48 hours later, or within an hour or so after it is on again. Work that is not pushed is lost then. To delete these files at once, choose Free up space in the computer's menu on [Computers](/settings/computers): it lists the deleted and done chats that still have files there, and asks first. A chat that is only closed keeps its files. To continue a done chat after that, write in it: it gets a new container with the pushed branch, and its agent first reads the earlier messages. A deleted chat must be restored first. On Windows, all chats are in one disk file, which also gets smaller by itself: when more than 20 GB of it is free and no chat is awake, the computer goes offline for some minutes and gives that space back to Windows. This needs WSL 3.0.1 or later (\`wsl --update\`). On a computer that was added before this feature, it starts after the next restart of Windows.
- A chat on a computer shows the computer's name with a status dot at the top. If the computer is offline, a line above the message box says so, and a new message waits and runs by itself when the computer is back. A message sent in the first minute or so after the connection broke can still end with an error, because Eva does not know yet that the computer is away. Send it again only when the chat shows that error: a message that is still queued runs by itself. If the set-up fails, the computer tries again by itself. The set-up keeps the computer awake while it is plugged in. Windows and Linux also stay awake with the lid closed; a Mac needs its lid open. After a restart, someone must sign in to Windows before the computer is online again.
- Remove ends Eva's access at once. The computer then deletes its chats and their files, also when it was offline at that moment. When no other Eva uses the computer, it deletes everything that the set-up made too. Work that is not pushed is lost. Docker stays on macOS and Linux. If the computer cannot reach Eva any more, the Remove dialog also has a command to run on it; that command removes every Eva from the computer.

Tabs beside the chat:
- Properties: the session's status, priority, base branch, labels and project. On the phone it is a tab above the chat.
- Preview: the running app, with device sizes, Select element and comments. The link needs an Eva login and works only for this sandbox. In a new tab, the toolbar shows who else has this chat's preview open, and you see their cursors on the same page. People in Eva's own Preview tab do not show there.
- Browser: the browser the agent drives, live. With the Floating agent browser [experimental feature](/settings/experimental) on (web only), it also shows in a small view-only window while the agent browses and the Browser tab is out of view.
- Review: the PRs, with summary, timeline, checks, commits and diff.
- Documents, Artifacts, Replies and Routines for this chat. Plan and Designs belong to \`/eva-plan\` and \`/eva-design\`.
- Terminal: a panel below the workspace.
- Editor, Computer and Files: turn them on in [Experimental](/settings/experimental).
- Custom tabs for other ports: add them in [Tabs](${appSettings}/tabs), each with a name, a port and an icon you pick from a list.

To change something on screen, use Select element in the Preview, write a comment and mention @Eva. A comment without @Eva is for the team only. Eva answers in the comment's thread and notifies the commenter; the chat shows the comment with her newest answer in one line. When one turn answers several comments or messages together, the answer can be in the main chat. In a project, a comment Eva sent to a session shows how far it is: Assigned, Building, In review, Merged or In preview. Hover the status (tap it on the phone) to see what it means.

To take back your own comment, open its menu and select Delete (on the phone, the bin button). This works while the comment says "Not sent yet", or for a comment without @Eva that has no replies and that Eva has not read. Eva reads those when her next turn starts. After that, open the comment's thread: "Cancel this" (while the work is open) or "Undo this" (once Eva has answered) writes the request to Eva in the reply box, and you send it. Cancel reaches Eva at once if she is working on that comment.

## Pull requests and reviews
- Eva commits and pushes the chat's branch at the end of a turn, and opens a draft PR when there are commits.
- Eva watches each PR of the chat. She wakes when checks fail, a reviewer comments, or the branch conflicts. Her reply is a few lines: what she changed and what you must decide.
- Eva can review each PR once. This is off by default: turn on "Review PRs automatically" per repo in [Repository](${appSettings}/config). The review starts when its checks first pass (or 10 minutes after it opens, when the repo has no checks). A second model reads the requests and the diff in its own sandbox; it cannot run or change anything. It uses a connected Claude or Cursor account, a different one from the author's when possible, and counts towards that account's limits. Possible faults arrive in the chat, where Eva checks each one and fixes the real ones. Nothing shows when it finds nothing. It never blocks a merge, and "found nothing" does not mean "no faults".
- "Mark PR ready" marks the PR ready for review.
- Chips above the chat box, on web and phone: "Recap chat" summarises the chat. "Add to Board" shows on personal work the user may put on the board. "Mark as Done" shows on an open session. "Resolve conflicts" shows on a session or task while its open PR conflicts with the base branch. "Merge PR" shows while the chat's main PR can merge and the agent is not working; it asks to confirm, then squash-merges by default.
- [Reviews](${repoPath}/reviews) lists the pull requests, with the diff, the checks and an AI recap. The user can approve, request changes, comment and merge there.
- To ship part of a chat as its own PR, use \`/eva-extract-pr\`. To fix conflicts, use \`/eva-resolve-conflicts\`.
- This repo's base branch is \`${hydration.baseBranch}\`. Change it in [Repository](${appSettings}/config).

## Projects
In the Work sidebar, open the arrow beside New session and select New project. Describe the goal in the project chat. The coordinator plans and creates the tasks but writes no code itself. Each task is a session with its own branch and PR. When a task finishes work from a preview comment, the coordinator answers in that comment's thread, with the screenshots and recordings of that change, and notifies the commenter. Other captures stay in the project chat. Project news stays in the project chat. The coordinator lists PRs to review together, when the running tasks finish, five are ready or the next work needs a merge. It posts failures and questions at once.
- With one person in the chat, every message goes to Eva. With more people, she answers only @Eva.
- Details, a tab in the panel beside Eva's chat, holds the project context, the project ledger, progress, summary and properties. On the phone it is a tab above the chat.
- The project ledger is a timeline of decisions, answers and finished tasks, then what happens now and what is next. "Show all" adds changes, research and notes.
- The bar above it is the coordinator's time estimate: solid is time passed, the lighter end is the likely finish window. It appears after the first estimate. Each change is in the timeline with its reason. Ask Eva in the project chat to estimate again.
- The coordinator keeps the project summary up to date. It explains the goal, the status, the decisions and what each finished session changed, with links to the sessions and PRs, so a new person can catch up from it alone.
- The project Preview tab shows the project branch in its own sandbox.
- Pick the coordinator's model in the project chat. The coordinator picks the model of each task it creates by how hard the work is: Sonnet for most work, Opus for hard work, Haiku for small mechanical work. Name a model in the project chat to choose it yourself, or change it in the task's chat.
- Views: the Work sidebar, the [board](/board) and [timeline](/projects/timeline). Projects have the same statuses as sessions. A project card on the board has a folder icon; open the project to see its progress. A project is In Review while a mentioned teammate owes a reply in its chat or in one of its sessions.

## Manager Ave
[Manager Ave](/ave) is the user's own orchestrator. Ave starts sessions and projects in any codebase the user can access, watches them and reports back. Ave writes no code. If the chat says that Ave is not set up, an admin must turn on "Use for Manager Ave" in one repo's Repository settings.

## Repeat work
Routines run inside one chat. Ask in the chat ("every weekday at 9, check the error log") or see the Routines tab. A routine runs on a schedule, or when a PR merges, CI fails or a PR gets review comments. A chat can have ${MAX_ENABLED_ROUTINES} routines on. A session inside a project has none, because its coordinator owns them.

[Automations](${repoPath}/automations) run for a codebase, on a schedule or on a GitHub event. Latest shows one run. In Run History on web or Runs on mobile, choose "Show older runs" for the next five. Options: Report only (no code changes), Actions (turn findings into sessions), Send email, Make a video, Share across apps. With Make a video on, a second agent records the running app after each successful run and makes a video with a moving cursor, zooms, titles and music; it shows on the run, where you can also stop it or make it again, and the run's email links to it. For the Weekly Changelog automation, whose title can't be changed, "Add to What's New" then shows it to everyone, and "Remove" takes it down again. Run Now works for scheduled automations, not for event ones. An email's subject starts with the app's name.

"Fix red main" has the setting "Merge safe fixes automatically", off by default. When it is on, Eva merges a fix PR after every check passes and Eva's review of it has no open findings. While "Review PRs automatically" is off for the repo, Eva does not merge it and sends a notification instead. A person must merge a fix that touches the schema, migrations, CI, or a check and its limits, or that removes or skips a test: Eva sends a notification. Eva also stops and notifies after two fixes in a day for the same check.

An automation with the same name in several apps is one row in the Automations sidebar, on web and phone. Select it to see its apps. Right-click an automation (long-press on the phone) to run, disable, delete or uninstall it.

The [Automations Hub](/automations), a button under New automation in the Automations sidebar, installs built-in ones. Each card names the apps that have it: select an app to open or uninstall it. Install asks which app:
${systemAutomationLines()}

## Documents, Testing Arena and artifacts
- [Documents](${repoPath}/documents): specs and notes that people edit together and agents read. Write one, or upload a .md or .txt file. Add one to a chat with \`#\`.
- [Testing Arena](${repoPath}/testing-arena): checks the app against a document. A code test reads the codebase and lists the gaps. Browser scenarios run in the app, and can run on every PR. Turn a gap into a session from the results.
- [Artifacts](/artifacts): HTML pages and dashboards that the agent builds and Eva hosts. Ask for one in chat.

## Skills
A skill is a set of instructions the agent loads for one kind of job. Type \`/\` to pick one. The [Skills](${appSettings}/skills) page lists both kinds:
- Eva skills come with Eva. Install or uninstall them there. Some are always installed.
- Repo skills are \`SKILL.md\` files under \`.agents/skills\` or \`.claude/skills\` on the base branch. Eva syncs them from GitHub, and "Sync from GitHub" does it at once.

## Models and accounts
Pick the model in the composer. The menu beside it sets effort and, where the model has them, thinking, context size and fast mode. The repo's default model is in [Repository](${appSettings}/config).
${modelLines()}

A turn runs on an AI account: the user's own or a teammate's shared one from [Accounts](/settings/accounts), or the team credential. Teammates can use a shared account but never see its credentials.

When an account hits its usage limit, Eva continues by herself after the reset. The card in the chat shows the time. The user can cancel that, or switch to another account.

## Secrets, connections and MCP
- [Secrets](${appSettings}/secrets/repo) are environment variables for one app. [Team secrets](/teams) apply to every codebase of the team. A repo value wins over a team value.
- Each secret has a scope: in the sandbox, snapshot builds only, or excluded from the sandbox.
- Connections (Linear, Sentry, PostHog, Vercel, Axiom, Supabase, GitHub and others) belong to a team. Open the team in [Teams](/teams), then Connections. Only team owners can allow writes. The GitHub connection acts as the person who connected it, on the repositories where Eva's GitHub App is installed.
- Extra MCP servers for agents go in \`.eva/mcp.json\` on the default branch. [MCP Config](${appSettings}/mcp-config) shows them and holds the root prompt.
- Eva is also an MCP server. Clients such as Claude Desktop and Claude Code connect to the \`/mcp\` endpoint of the Eva backend and sign in with the user's Eva login. They see only what that user can access. If the user does not know the address, their Eva admin does.
- In a chat, Eva can read the data of any codebase that the person who sent the message can access, not only the chat's own. An automation run reads its own codebase only.

## Snapshots
A snapshot is a prebuilt sandbox image with the tools and dependencies. Rebuild it in [Snapshots](${appSettings}/snapshots), by hand or on a schedule. Rebuild after a change to the build commands or seed data. A seeded snapshot also holds the running database and needs stop commands in the app's config.

## Teams, inbox and stats
- [Teams](/teams): members, codebases, secrets, connections and artifacts. Roles are owner and member. Only owners add members, remove them or change roles.
- [Inbox](/inbox): what waits on you, newest first: requests from teammates, Eva's questions, decisions an agent needs, failed runs in accessible projects and the user's open standalone tasks, and the user's own automation emails that are ready to send or failed to send. A row stays after it is read, until it is resolved: reply, answer, retry, or send or discard the email. Only a teammate's request has Dismiss. PRs to review are on the [board](/board). There is no list of past notifications. Email and desktop pop-ups are in [Notifications](/settings/notifications).
- To notify a teammate, pick their name from the \`@\` list in a chat, or ask Eva to notify them ("ask Kezia to review this session"). A name typed as plain text notifies nobody.
- [Today](/today): the daily standup. It needs the Daily standup automation.
- [Stats](/stats): Impact (PRs), Usage (tokens and API-equivalent cost) and Runs.
- [Feedback](/feedback): thumbs on replies and recaps, and reports agents send. Users see reports from chats they can open and their own from outside Eva. Eva admins see all.

## Personal settings
Open them from the avatar menu. App settings are behind the gear in the left rail.
- [Personalisation](/settings/personalisation): a role preset (Business, Developer or Designer) that sets how Eva writes, and custom instructions for every chat. Replies stay short and in plain words with any role. Developer also names the main files when Eva reports a code change. Ask for longer replies in custom instructions.
- [Theme](/settings/theme) and [Shortcuts](/settings/shortcuts).
- [Experimental](/settings/experimental): optional features, such as Simple view (hides developer tools), Messaging-style chat, voice dictation, skill suggestions and reply chime.
- Instructions for one app's agents: [App](${appSettings}/app). It also shows the app's commands.
- Agent memory (per repo, in [Repository](${appSettings}/config)): agents keep notes in \`.eva/memory\`.

Eva also has an Android app. Chats, projects, reviews, documents, automations and settings are in it. Environment, in the app's Settings, switches between two Eva installs. Each keeps its own sign-in and its own data, so chats from one do not show in the other.

## Default shortcuts
\`Mod\` is Cmd on a Mac and Ctrl elsewhere. \`Alt\` is Option on a Mac. The user can change each one in [Shortcuts](/settings/shortcuts).

${shortcutLines()}

## Common problems
- Eva does not reply: the message mentions only teammates (add @Eva), it waits in the queue, or the account is at its usage limit.
- The preview is blank: the first compile can take a minute or two. Then read \`get_dev_server_logs\`. A missing secret or a wrong port in \`.eva/config.json\` is a common cause.
- The Eva toolbar or comments in the preview look old: open the Preview ⋯ menu and select "Restart preview proxy". The dev server keeps running.
- The preview link stopped working: the sandbox sleeps or is gone. Open the chat and wake Eva.
- A new secret has no effect: check its scope, then restart the dev server. A value used by the snapshot needs a rebuild.
- A repo skill is missing: it must be on the base branch. Then select "Sync from GitHub".
- No PR appeared: the turn made no commits, or the push failed. The chat shows a failed push.
- A setting is missing: Simple view hides developer pages, and some settings are for team owners or Eva admins only.
`;
}
