const NOTES: Record<string, string> = {
  "01-title": `Open on the promise: in the next twenty minutes you will see what Eva changed this summer, and what it means for your work.
Detail: the logo breathes on an eight-second loop and the title lands word by word, so let it settle before speaking. Say up front that every number comes from the project's own records, so questions can be answered rather than deflected.
Figures: the window is 12 June to 10 September 2026, taken from Eva's git history.
Next: None of it was built on a laptop.`,

  "03-cloud": `None of this was built on a laptop, and that is what makes the rest of the deck possible.
→ Step 1: the laptop lifts into the cloud. Every change was written, tested and shipped from a browser tab, inside Eva's own cloud workspaces.
→ Step 2: the three counters and the source line. Say each label in full.
Detail: authorship comes from the author field on each change, so a change Eva wrote and a person merged still counts as Eva's.
Figures: 346 changes authored by Eva; 33 bundles finished alone since August; 10 in August against 23 in 1 to 10 September.
Next: Those cloud workspaces used to be slow to start, and that one wait shaped how the whole tool felt.`,

  "04-sessions": `So over the summer, sessions grew from a chat box into a proper workspace.
There's twelve changes on here, so I'll just give you the three themes.
→ July, the workspace filled out: follow-up queue, built-in browser, files explorer, tabs and plan mode.
→ August, it got better at telling you what's going on: inbox badge and chime, mobile, usage limits up front, and auto-archive notices.
→ And September, it got better at recovering by itself, like switching account when a limit hits, and fewer stuck turns.
So by the end of the summer, a session was a proper place to work.`,

  "05-simple-mode": `So for non-engineers, the answer was to take machinery away, not add more explanation.
Simple Mode was just a setting, not a separate app, and it hid the files, consoles, settings and meters, so you were left with the conversation.
The picker on the right is the real component we shipped.
→ The long model list became one five-step slider: cheaper, faster models on the left, the strongest on the right, and nothing else to configure.`,

  "friday-b24-abstracted": `In Simple Mode, the only things that matter are what you ask for and what you get back. Everything in between is Eva's job.
→ Step 1: the machinery is tucked away. Which model to use, how hard it should think, its thinking, how much it can hold in memory at once, which connected tools it can reach, and which skills to load: all of it goes inside Eva.
→ Step 2: what is left is the line from your prompt to the result. That is the whole experience.
Detail: each of these is a real setting in tools like Eva, and each one used to be the user's problem. A context window is how much of the conversation and code the model can keep in view; the reasoning level is how long it thinks before answering; MCP tools are the connections to other systems; skills are saved instructions for repeat jobs. In Simple Mode, Eva chooses sensible defaults, Jev suggests the right skill, and the tools are already connected. Be accurate if asked: Simple Mode still offers the one model slider for people who want it, and Advanced view shows every control.
Figures: Simple Mode landed 14 August 2026; the slider replaced the model list on 24 August 2026; skill suggestions by Jev, 21 September 2026.
Next: The other way to save effort is to never explain the same job twice.`,

  "06-automerge": `One click from a person, and everything after it is automatic.
→ Step 1: the pipeline runs through to production. The only human step is marking the work ready; the Grok bot does the rest.
→ Step 2: the nightly routines card. These open their own bundles overnight, so the morning starts with work to review rather than work to start.
Detail: always-on checks were retired in August because the agent had already checked its own work in the sandbox, so running them again added waiting, not safety.
Figures: auto-merge landed 3 September 2026. Six nightly routines: critical bugs, test coverage, docs, code structure, code quality and an 08:00 standup.
Next: Those overnight routines are the next story: work that starts itself.`,

  "07-sandbox": `So if every job got its own isolated workspace, starting one had to be cheap, and it used to be a coffee break.
But Daytona gave us a lot of issues: sandboxes crashing, the dev server crashing, type checking breaking the sandbox, and builds crashing the server.
It also couldn't snapshot a running sandbox, like one with a seeded database, which we needed.
→ On top's Daytona, the old provider, and underneath's Vercel Sandbox, and I'll just let it run.
About forty seconds before, under one now, so more than forty times faster.
Those were measured before and after the move, which landed in early July.
That mattered cos the whole point of getting off the laptop was a fresh workspace per job, and forty seconds every time would've undercut it.
And we didn't give anything up: the same workspace still has a terminal, a live preview, a desktop and snapshots.
So speed's half of it, and the other half's cost.`,

  "08-more": `A deliberate flood: eight more things from the same three months, none with its own slide.
Detail: do not read the grid. Pick two the room will care about and move on. If asked: suggested edits, where a document change waits for someone to accept it; Claude's built-in skills in the same slash picker; previews that stay put after you leave a session; rebindable keyboard shortcuts; rich link previews, where Figma, Linear, Sentry and PostHog links become chips; editing files in the browser; and reading sibling repos, so Eva can look across your other codebases. The 94% is the loading shimmer's main-thread cost after the September animation work; it has its own slide in the annual deck.
Figures: suggestion mode 10 June 2026; Claude's skills 22 August 2026; lasting previews 14 August 2026; shortcuts 6 August 2026. All eight shipped June to September 2026.
Next: Which leaves the last step of the loop: checking the work, and that is where the bottleneck now sits.`,

  "09-team": `So this is colleagues raising work in Eva themselves, not me raising it for them.
The pattern was the same each time: they described it, Eva built it, they reviewed it.
→ Matt, since May, on the referral portal: the AQP list map, the referral dashboard, and referral tabs with cancellation reasons.
→ Zuza, since March, on design and admin, and the heaviest user after me: user management, admin KPI dashboards, and polish on cards, badges and tables.
→ Kezia, since May, on the referral portal and domiciliary care: exports and audit trails, broker and borough filters, and automated decline and expiry emails.
→ Krzys, since July: eProcurement evaluation and moderation, KPI fixes, and a planned move of the backend to Effect.
→ George, since September, on testing: checking assessment outcomes, auto-archiving and new emails in their own sandboxes, and speeding up Referral Portal loads.
→ And me, since January: the domiciliary care and nursing home SUPA archives, and eProcurement fixes.
So that's 400 pieces of work raised by colleagues, up to the end of October.`,

  "10-code-reviews": `Reading every change by hand was the slowest step, so it moved to the model and people kept the part that matters.
→ Step 1: the strike draws through all five old habits and the old lane fades back.
→ Step 2: the two statements. The model reads the whole change, finds ordinary bugs, suggests the fix and runs the checks. People still hold data structure changes, deletions and migrations, payments, permissions and access, and anything hard to roll back.
→ Step 3: the closing line. This is the sentence to leave in the room.
Detail: the resting state is the old way: every line read by a person, comments back and forth, days waiting for a reviewer, small bugs still slipping through, and a one-line change treated like a database migration. The mechanics are the nightly critical bugs and code quality routines, and auto-merge.
Next: If most changes can be undone, the way we work starts to change.`,

  "11-whats-next": `The constraint has moved: Eva now finishes work faster than people can check it in.
→ Step 1: the review segment glows and the 43 card arrives. That is more finished work waiting than the 29 already merged.
→ Step 2: the four pipeline steps. The fix is not to review faster; it is to give CarePulse the pipeline Eva already runs on itself, the same auto-merge and nightly routines shown earlier.
Detail: cancelled work is shown rather than hidden, because a queue that quietly drops items is not a queue.
Figures: 141 quick tasks: 29 done, 43 waiting in code review, 14 in business check, 25 not started, 30 cancelled. CarePulse quick tasks created in Eva, 1 June to 10 September 2026, by status on 11 September 2026.
Next: Eva already has the answer to that queue; here is how it works, and the goal for CarePulse.`,

  "friday-b19-pipeline": `So on Eva, dragging a task into code review is now the last thing a person does.
→ The task moves from In Progress to Code Review, and that one move wakes up the Grok bot.
→ Then the bot applies the database changes, deploys the backend, then merges the pull request.
Database first, so new code never runs against a database that isn't ready yet.
The task moves itself to Merged, and the new button's live on the page.
The board and page are an illustration, not a recording, but Eva's worked like this since September.
→ The goal's the same for CarePulse: the moment a task goes to code review, it's on the CarePulse repo a few minutes later.
That's a goal, not a date, and "a few minutes" is the target, not something I've measured.
It needs the model checks first, and a person signing off anything risky.
And making those checks good is where the chat feedback comes in.`,

  "12-future": `Three shifts to expect, each already true inside Eva rather than predicted.
→ Step 1: more automations. Routine work runs on a schedule or a trigger, and people set direction rather than tasks.
→ Step 2: mistakes become cheap. When a change can be remade in minutes, being wrong stops being expensive. Try more, worry less.
→ Step 3: everything in sandboxes, managed from chat, and the fleet lights up. Eva's own development already works this way, and the Grok bot merges its changes. Next, the same for all our work.
Detail: say plainly that this is a direction of travel, not a plan with dates. Nothing here is a commitment. The fleet picture is one person, many agents, each in its own sandbox.
Next: So if the machines do more of the doing, what is left for us?`,

  "friday-b25-ask-judge": `When the model can do the doing, two skills are left, and they belong to everyone in the room, not only developers.
→ Step 1: knowing what to ask. A clear request, with what is wrong today and what good looks like, is most of the work.
→ Step 2: knowing how to judge the answer. Looking at the preview and saying "that is right" or "that is not what we need" is the other half.
→ Step 3: and that matters more each month the models improve, because the doing gets cheaper and the asking and judging do not.
Detail: this is the bridge from Eva's features to people. Every feature tonight serves one of these two halves: Jev's prompt check helps you ask, previews and reviews help you judge. Present it as an idea, not a quotation.
Next: That raises the obvious question: what is left for the developers?`,

  "13-developer": `The job did not disappear when the model started writing the code; it moved.
→ Step 1: the bracket lands over Sweeper and Maintainer. That blend, the Gardener, is the work that is growing.
→ Step 2: what gardening means: lints, types, checks and written rules the model reads before it starts.
→ Step 3: the CarePulse line. The biggest single job is finishing the v3 migration, because it removes most of what trips the model up today.
Detail: the resting state is the five archetypes. Prototyper: ideas that mostly never ship. Builder: prototype into product. Sweeper: simplifies and removes. Grower: iterates towards fit. Maintainer: keeps a mature system safe and fast.
Figures: archetypes from Boris Cherny, X, 28 June 2026; eight months without hand-written code, Fortune Brainstorm Tech, reported 11 June 2026.
Next: Others build tools like this too, so why build our own?`,

  "14-personal": `Cloud coding agents are now a category; ours is not the cleverest, but it is the one we can bend.
→ Step 1: what Eva has that the others do not: our repositories, data and rules, new features in an afternoon by anyone on the team, and the freedom to delete anything unused.
→ Step 2: the demo switches into Simple Mode, the same product with the machinery removed.
→ Step 3: the Notion line. Notion began as notes and kept adding features most people never open; software that serves everyone ends up fitting no one.
Detail: name the six competitors without disparaging them; they are all good, they simply do not know CarePulse, our team or our rules.
Figures: comparison reflects our own use, September 2026. Product names are their owners' trademarks.
Next: So what should you do with any of this on Monday?`,

  "15-closing": `So one last thing: this whole deck was built in Eva, by Eva, the same way everything else this year was.
If you take one thing away, it's that Eva got good enough to build its own presentation.
So yeah, that's pretty much it, thanks for listening.
Happy to take any questions.`,

  "friday-b01-ask": `This is the tool in use: a sentence in, working software out.
→ Step 1: the cloud workspace. Eva builds it somewhere that is not anyone's laptop, so nothing is installed and nothing can break locally.
→ Step 2: the live preview. A non-technical colleague can judge the work themselves rather than read a summary. You try it, ask for changes, and the loop runs again.
→ Step 3: the closing line. Leave it in the room.
Detail: the ask is typed in plain English into an ordinary chat box. There is no form, ticket, queue or handover. If asked what happens to the sentence: Eva reads the codebase, writes the change, runs the checks, and only then offers it back.
Next: That middle step, trying it yourself, is worth a closer look.`,

  "friday-b02-preview": `A preview you can click through is the difference between trusting a summary and seeing the thing.
→ Step 1: the frame walks phone, tablet, then desktop, with rotate and screenshot buttons. Anyone can check a change on the device colleagues use, without owning it.
→ Step 2: the note pin drops. Click any element and leave a note attached to it, so feedback points at the thing rather than describing where it is.
Detail: a preview outlives the conversation that made it, so someone with ten minutes in the afternoon can still use it. None of this is merged: it is a proposal to walk through before anyone agrees to it.
Figures: click-to-comment and the three widths, 21 July 2026; device toolbar with rotate and screenshot, 25 August 2026; previews surviving a session being left, 14 August 2026.
Next: Not every ask is the same size, and Eva has three ways to take one.`,

  "friday-b03-inbox": `Work that needs a person used to be scattered across email, chat and tabs; now there is one list.
→ Step 1: a row selects and the linked page appears beside it. Nothing opens in a new tab, and the whole list runs on the arrow keys.
→ Step 2: the browser tab and its count. A two-note chime plays even in a background tab, and the unread count sits on the tab itself, so you can see whether anything is waiting without switching.
Detail: a row can be marked unread again, because reading something is not the same as dealing with it.
Figures: two-pane inbox with in-place preview and arrow-key navigation, 20 August 2026; chime and unread count on the tab, 1 August 2026; mark unread again, 29 August 2026.
Next: All of this was built for people who are not engineers, so we also took things away.`,

  "friday-b04-documents": `Plans, notes and specifications live in Eva, and several people can be in the same one at once.
→ Step 1: the comment pin anchors to a line. Comments attach to the text they are about and can be resolved, so a document does not collect stale argument.
→ Step 2: the version list. Every edit is kept, so you can see what the document said before and who changed it.
Detail: the resting state is two people typing in one paragraph at once. Suggestion mode proposes an edit for someone else to accept, so a plan can be reviewed without being overwritten. Eva reads these documents while it works, so writing the plan down is how you brief it.
Figures: collaborative editing, anchored comments, suggestion mode and version history all landed 10 June 2026.
Next: When the work is several jobs, it becomes a project.`,

  "friday-b06-projects": `When a job is really several jobs, you need to see its shape, and the roadmap shows it.
→ Step 1: the bars fill. Each bar is one job, and how far it has filled is how far along it is, so the whole piece of work reads at a glance.
→ Step 2: the zoom changes and the bars re-scale. Quarter, month or week, whether you are looking at the year or this afternoon.
Detail: there is a jump to today, and the roadmap can be dragged through time, so a long project stays navigable. Jobs run in the order laid out, so a later job can wait on an earlier one.
Figures: the projects timeline was rebuilt as a roadmap with completion bars, quarter, month and week zoom, a jump to today and drag-to-pan, 17 June 2026.
Next: With several jobs running, you need one place where the finished ones come back to you.`,

  "friday-b07-three-ways": `One engine, three sizes of ask, and you choose by the size of the job, not by who is asking.
→ Step 1: a session. A running conversation about one codebase that stays open as long as the work does, so you can iterate and come back.
→ Step 2: a project. Several jobs in order, laid out on a roadmap.
→ Step 3: the closing line. Nobody has to learn three products.
Detail: the resting state is a quick task: one job, start to finish, no conversation expected. Describe it once and the finished work comes back for review. If asked which to use: start with a quick task and move up only when the job is bigger than one ask.
Next: Bigger jobs start with writing things down, so documents now live inside Eva.`,

  "friday-b09-automations": `Some work does not need a person to start it, so it now starts itself overnight.
→ Step 1: the dial sweeps from three to five in the morning and the five routines light up in order. They are ready-made; installing one takes a click, not retyping instructions.
→ Step 2: the review cards land. The routines open their own bundles of changes, so the morning starts with finished work to look at.
Detail: the Automations Hub is a shelf of routines anyone on a codebase can install; before it, each person rewrote the same instruction. The five are staggered so they do not compete for the same machines. Times are UTC.
Figures: the Automations Hub landed 6 August 2026. The five routines (critical bugs, test coverage, docs, code structure, code-quality review) were added 21 August 2026, staggered 03:00 to 05:00 UTC.
Next: One more routine runs at eight, and it is written for you.`,

  "friday-b10-standup": `Every weekday morning a short summary of the day before is written for you, in plain English.
→ Step 1: the summary writes itself into the card. About 150 words, readable by someone who has never opened the codebase.
→ Step 2: the Today and Yesterday timeline slides in. That is the /today page, where the summaries stack up day by day.
Detail: the routine is read-only; it writes about what happened and cannot change anything. The first version read like an engineer's log, so the next day its instructions banned file names and jargon. The words on the card show the shape of a summary, not a real one.
Figures: the 08:00 UTC weekday summary started 20 August 2026 and was rewritten for non-technical readers on 21 August 2026.
Next: And once a week, Eva writes up everything that shipped.`,

  "friday-b11-skills": `A skill is a command someone has already written down, so nobody explains the same job twice.
→ Step 1: the picker opens out of the composer and the commands stagger in. There is nothing to remember: type a slash and choose.
Detail: skills are turned on per codebase from Settings, with no change to the code, and then appear for everyone in it. Claude's built-in skills joined the same picker a fortnight later. The six on screen are real commands from this codebase.
Figures: Eva's own skills landed 6 August 2026; Claude's built-in skills joined the picker on 22 August 2026.
Next: And sometimes Eva can guess what you will ask next.`,

  "friday-b23-predictions": `When Eva finishes a reply, it guesses what you will probably say next, so the next step is often a single key.
→ Step 1: the prediction appears in the empty message box as grey text, in place of the usual placeholder.
→ Step 2: press Tab and it becomes your message. You can edit it or send it as it is.
→ Step 3: the rules. It only appears when Eva is waiting on you, it reads the recent conversation to make its guess, and it never sends anything by itself.
Detail: this is an experimental setting, switched on under Settings, Experimental, Composer predictions. A small, fast model reads the last 30 messages and suggests one short line. It makes one guess per reply and remembers it, so clearing the box shows the same guess again without asking twice. It stays quiet when the turn failed, is still running, or Eva asked you a question. The chat on screen is an example. It is a writing model, not Jev, because it has to produce words rather than score them.
Figures: experimental flag added 10 October 2026 (Eva pull request 932). Suggestions are capped at 280 characters. Source: Eva git history and code.
Next: So far, you have done the asking. From here, Eva starts to work on its own.`,

  "friday-b12-ave": `One permanent chat sits above all the others and keeps track of them for you.
→ Step 1: the lines draw out to six running agents. From this one chat you can list them, look inside, message or stop any of them, across every codebase, and it is told when each finishes.
→ Step 2: two report back with a tick. You do not go looking; finished work comes to you.
Detail: it started as a master chat that could also write code, and that was the wrong shape: a supervisor that keeps editing stops supervising. Six days later it was renamed Manager Ave and limited to supervising.
Figures: the master chat landed 18 August 2026; it became Manager Ave, restricted to supervising, on 24 August 2026.
Next: Once the work is finished, getting it live now takes one click.`,

  "friday-b13-reliability": `So things still went wrong; what changed was how long you were left not knowing.
Look at this first card: before, a dead agent would sit there showing Working for up to two hours.
→ So I made a watchdog close the turn within minutes and keep whatever was already written.
→ If a turn stalled before it had written anything, it tried once more on its own before anyone was told.
→ And if you hit your usage limit, the chat said so, said when it reset, and let you switch to a teammate's shared account in one click.
Under all of it, I made a turn's lifecycle a state machine, so it couldn't end up in an invalid state, which was exactly what kept happening before the Q3 clean-up.
So the work went into making errors preventable, and when you do hit one, you can carry on.`,

  "friday-b14-mobile": `Work gets raised when you think of it, which is usually not at a desk.
→ Step 1: the desktop frame folds into a phone and the content reflows into one pane. Pinch-zoom is back, and controls sit where a thumb can reach.
Detail: there is no app to install. This is the same web app in a phone browser; a separate mobile app was abandoned and deleted in May 2026. Every route was audited, not just a few, and a second pass followed a fortnight later.
Figures: the responsive audit landed 17 August 2026, with a second pass on 4 September 2026. The target was every route at 640 pixels wide and below.
Next: Some of what Eva makes is not software at all, just something to look at.`,

  "friday-b15-artifacts": `Not everything an agent makes belongs in a codebase; some of it just needs to be looked at.
→ Step 1: the saved page becomes a hosted page with a link anyone on the team can open.
→ Step 2: the tabs arrive on the chat. Artifacts and Documents sit beside the conversation, so what was made is next to where it was asked for.
Detail: useful for a one-off report, a comparison table or a small interactive view that would otherwise be pasted into a message and lost. For three months the pages existed but were awkward to find again, until the tabs came.
Figures: hosted artifacts landed 17 June 2026; every chat gained Artifacts and Documents tabs on 12 September 2026.
Next: There is plenty more that never earned its own slide.`,

  "friday-b16-close": `Close on three things to do on Monday, not on a summary of the deck.
→ Step 1: raise one quick task. One sentence describing what you want is enough to start.
→ Step 2: open the inbox. Finished work is waiting there rather than needing to be chased.
→ Step 3: review what is waiting, then the closing line lands. Say it and stop.
Detail: do not add new material here. If anyone asks where to start, the answer is the smallest annoying thing they already know about. The gradient behind the list moves slowly on purpose; let it run while the room reads.
Next: One last thing about how this deck itself was made.`,

  "friday-b22-weekly-changelog": `Once a week, Eva tells everyone what changed, in plain English, without anyone writing it.
→ Step 1: the email opens. This is the real template Eva sends, with example text. Sections for new features, things that got faster, and fixes, each a short sentence a non-developer can read.
→ Step 2: the facts. It runs every Monday morning by itself, Eva writes it from what shipped that week, and it has gone out 35 times since April.
Detail: the Eva Weekly Changelog is an ordinary automation, the same kind anyone can set up. Each Monday at 03:00 UTC it reads that week's entries in Eva's internal changelog, rewrites them in plain English, and emails it to everyone who has email notifications switched on. The same text appears as a pop-up in the app the next time you open it. The bullets on screen are an example in the real format, not a real edition.
Figures: 39 runs, 35 successful, first run 11 April 2026, latest 12 October 2026; schedule Monday 03:00 UTC. Source: Eva production records, read 15 October 2026.
Next: Underneath much of this, one small model makes the small decisions.`,

  "friday-b20-jev-what": `So the point of Jev is that it never writes anything, it only judges.
→ A typical model writes new text back, and the wording changes every time, so it's hard for software to act on automatically.
→ Jev scored each item against one condition, here "is this urgent?", I set the line, and Eva acted on anything above it.
→ So it's just your data, plus a condition, gives a score for each item, and cos the question's fixed, the same item gets the same judgement every time, which is what makes it safe to automate.
→ Each check cost fractions of a penny, by our own estimate, and came back in under a second, so Eva could run it on every item, every time, not a sample.
The items and scores here are just an illustration, not a real call.`,

  "friday-b17-jev": `Ten small decisions inside Eva, all made by the same model.
→ Step 1: the three you will notice. Before a quick task runs, Jev checks the prompt says where the change goes, what should happen, and what is wrong today, and nudges you if not. As you type, it picks the skill that fits. And when an agent has a question for the team, Jev picks who should answer it, one yes or no per teammate.
→ Step 2: seven more. It tags tasks, sorts the overnight findings by severity and spots duplicates, decides whether an @-mention needs an email or just an inbox row, lets any agent ask its own questions through Eva's evaluate tool, flags changes in a turn that nobody asked for, lays out the interactive panels agents show in chat, and picks the emoji reactions that fit a comment.
Detail: each card shows the question Jev is given, shortened from the code. Real thresholds differ by use: tags at 60%, duplicate hints at 70%, the draft nudge below 50%. Teammate routing sits behind the Ask teammates experiment and is reached by agents through the ask_teammate tool; if Jev is down or picks nobody, a keyword match takes over. Every use fails safe: no answer from Jev means Eva carries on as it did before.
Figures: evaluate tool, task tags, findings triage, draft readiness, mention urgency and skill suggestions, 21 September 2026; scope check and chat panels, 22 September 2026; emoji reactions, 26 September 2026; teammate routing, 12 October 2026. Source: Eva git history.
Next: And it has started to appear in CarePulse too.`,

  "friday-b21-jev-carepulse": `So CarePulse's first use of Jev was the PID checker, flagging personal details as a broker types them into a referral form.
→ Say the broker types a note that names someone and gives a phone number.
About a second and a half after they stop typing, Jev scores the field against "could this text identify a specific person?", and if it's over the line the field turns orange with "May contain personal details".
The example's made up, it doesn't identify anyone.
→ The safeguards: it only warned, it never blocked posting, zero data retention was requested, and if Jev was unavailable, fixed pattern rules for things like NHS numbers and phone numbers still ran.
The 50% line is our own assumption, so we'll review it if brokers report false alarms or misses.
It went into CarePulse in October.
And building that checker taught me the next lesson.`,

  "friday-b18-limits": `So this is my view, not a measured law: the models keep getting better, but the problems we wrote about in February were still the ones we wrote about in September.
→ Each step on this ladder is a new model added to Eva, ten of them from April to September, from Anthropic, OpenAI and xAI, and it shows when each one arrived, not how good it is.
→ These four lines run from each problem's first mention in our changelog to its latest: it loses the thread, it gets stuck, it needs a human guard, and work waits for review.
Three were on record before the first model on the ladder even arrived, and all four were still being fixed in late summer.
In March a quick task hung on "Generating response", and in September we still had a turn left stalled.
The lanes show what got written about, not how often it happened.
→ So if better models alone fixed these, the lines would end, and they don't.
To me that suggests fully automating software development is nearing a limit, and the work left is judgement, review and the systems around the model.`,

  "bee-01-title": `So, this is Bee.
→ It's a small app I built that sits at the top of your screen during meetings.
It's honestly just something I've been playing around with.
It listens to the conversation, and when something comes up that you've already got notes on, it finds them and shows you, right there.
→ So the short version — it listens to your meeting and finds what you already know.
And it's not a meeting bot either — nobody else in the call can see it, it's just on your own laptop.
Let me start with why I built it.`,

  "bee-02-problem": `So I'm pretty sure everyone's been in this meeting.
→ Someone goes, "Last time we agreed something on the provider onboarding. What was it?"
And you know the answer's somewhere — it's in your notes, or in last meeting's summary.
→ So you start searching by hand, typing "provider… onboarding… notes…", and your notes are all over the place.
And meanwhile the clock's running, and everyone's just sat there waiting for you.
So the problem isn't that the answer doesn't exist — it's finding it in those ten seconds while everyone's waiting on you.
And that's exactly what Bee's for.`,

  "bee-03-notch": `So this is where Bee lives — a small bar at the top centre of your screen, kinda like the notch on a phone.
→ During the call it's just listening.
→ Then when it hears something it can actually help with, the bar grows into a short answer, and it tells you which note it came from.
It's only ever one or two short tips, never a wall of text, cos you're meant to be in the meeting, not reading.
So how does it get from hearing something to showing you the answer?`,

  "bee-04-listens": `So it's three steps — it listens, it finds, it tips — and it all happens in about the time it takes someone to finish their sentence.
→ First, it hears.
Alex says something like "the provider onboarding we talked about last time", and Bee picks that phrase up.
→ Then it finds.
It searches through your own notes, and a small fast model called Jev ranks which ones actually match.
So here it's Provider call.md that lights up — not just any note with "provider" in it.
→ And then it tips.
Another model turns that best match into one short line in the bar, and shows you the note it came from, so you can check it.
So you didn't have to ask it anything — it heard the question and had the answer ready.
But what if the answer's not in your notes at all?`,

  "bee-05-web": `So when the answer's not in your notes, Bee just looks it up on the web.
→ Say someone in the meeting asks a question nobody knows off the top of their head.
Bee hears it, searches, and puts a short answer in the bar.
→ And underneath you get the sources, so you can see exactly where it came from and click through to check.
→ Then it just moves on to the next one, and the next.
I'm not gonna read these out — honestly I don't know half of this stuff myself, which is kinda the point.
You don't need to be the expert in the room — Bee looks it up and shows you where the answer came from.
And having Bee would have been useful, and saved time, during a recent one-to-one with Krzys.`,

  "bee-11-real-meeting": `So this one's a real example — it was just a casual chat with Krzys.
→ I asked whether Convex can run more than one local deployment, so Eva could use it.
On the left is what I actually did — one Google search after another, skimming the results each time.
On the right is what Bee would have shown me: yes, each copy of the project gets its own, and agent mode starts one with no login.
→ Then I asked whether you can pass MCP servers into the Claude Agent SDK.
Same thing again — more searching by hand, while Bee would've just said yes, through the mcpServers option.
→ So Bee would have answered before I'd even finished typing.
Instead, I did it the old-fashioned way — typing, while Krzys sat there waiting.
And then when the meeting ends, the summary just writes itself.`,

  "bee-06-summary": `So normally, after a meeting, someone has to sit there and write up the notes.
→ With Bee, the summary just writes itself — the whole meeting folds down into one short summary, on its own.
→ You get the decisions, in plain sentences.
→ The action items, each with an owner, so it's clear who's doing what.
→ And it's saved as a note — so next time someone says "last time we…", Bee can actually find it.
→ And if you missed the meeting, someone who was there just forwards you that file, and you're caught up on what was decided and who's doing what.
So that works great for one person, but it's even better as a team.`,

  "bee-07-teams": `So this is Teams mode, where everyone's Bee works together.
Picture the room from above — three people, each with Bee on their own laptop.
→ Alex speaks, and only Alex's Bee hears it — that's the ripple — and the line goes straight into the team summary.
→ Then Jo, then Sam, and so on — and every line lands in that person's colour.
That's why everyone in the meeting needs Bee running on their own laptop.
→ Cos each line comes from that person's own microphone, so the name's never a guess.
So you might be thinking — Teams already does transcripts, so what's the difference?`,

  "bee-14-compare": `So Teams already makes a transcript, so it's fair to ask what Bee actually adds.
This is just how each one works.
→ What was said — to be fair, Teams gets the names right, but it mishears some of the words, so the transcript isn't always what people actually said.
Bee takes each line from that person's own mic, up close, so it's working from clear audio.
→ During the meeting — Teams gives you a live transcript to read, Bee gives you one or two short tips from your notes and the web, only when they help.
→ And your notes — Teams keeps transcripts in Microsoft 365, Bee keeps your notes and summaries on your own computer.
So Teams is fine as a record — Bee's more about helping you while you're actually in the conversation.
Which brings up the obvious question — what about privacy?`,

  "bee-08-private": `So privacy — Bee was built to be safe to just leave on.
→ Say you start sharing your screen — the bar just disappears from what everyone else sees, so you're never accidentally showing a tip.
→ And there's four things it promises.
No transcript on screen.
It hides when you share your screen.
Your notes and summaries stay on your computer.
And nothing joins a meeting unless you click.
So you're always the one in control of what it does.
And after "is it safe", the next question's always — what does it cost?`,

  "bee-13-cost": `So what does it cost us? Basically nothing extra.
→ Our Teams plan comes with $500 of AI usage every month, included, at no extra cost.
→ And that's what Bee runs on — turning speech into text, finding the right note, and writing the tip.
That allowance is meant for exactly this kind of project.
So trying it doesn't cost us anything we're not already paying for.
And it fits in with the connectors you already use.`,

  "bee-09-tools": `So Bee plugs into the connectors you already use.
→ Eva for the team's work, vmem for your history, or basically any app that speaks MCP, which is just a standard way for AI to plug into other apps.
→ And it reads the meeting details from Outlook and Teams on your own computer, so it knows which meeting you're in and who's in it.
So you don't have to tell it anything — it already knows the context.
Now let me step back for a sec — why's Bee built this way?`,

  "bee-12-background": `So here's the bigger idea behind it.
Look at the Grok bot, Muse, Instinct and Dots — they've exploded in usage, and I think it's cos of how easy they are to use.
They just work, and they do most of it in the background.
→ Think about an agent you have to steer.
You pick the model, how hard it should think, the skill, the MCP tools, you watch the context window fill up and get compacted, you read the thinking, parse paragraphs of output, and then steer it again.
It only works while you're sat there watching it.
→ Now compare that to the Grok bot.
You send it one message, and it just does the work in the background and sends you updates, like a co-worker would.
No skills, no MCPs, no traces to read.
→ And Bee's that same idea, but for meetings — it listens, searches and reminds you, without you asking or steering it.
→ And we've taken the same lesson back into Eva.
In Simple Mode, which has been enabled by default for everyone for the past few months, you don't think about starting or stopping a sandbox any more — it wakes up when you send a message, and goes to sleep when it's idle.
So yeah, this has been one of our biggest product learnings: the less an agent asks of you, the more you actually use it.
So, one thing I'd ask.`,

  "bee-10-close": `→ So the one thing I'd ask is, just try it in your next meeting.
It runs on Windows and Mac, and if you want to help test it out, just message me after.
Bee's still in progress, but what do we think — would you use Bee?
→ So yeah, that's pretty much it — any questions?`,

  "a01-title": `So this is my annual CDM review.
A year ago I was writing every line myself in an IDE; now I direct agents, and I own the platform the team builds with, so a lot of this is about how I've grown, not just what got built.
Most of it's Eva, which I've been building since January, plus CarePulse and four side projects: vmem, flowtape, Redline and Bee.
And at the end I'll map it all back to the senior engineer framework.
So let's start with Eva, cos it's the biggest bit.`,

  "a02-origin": `So that's the year on one line.
→ The first session and the first quick task came within about two weeks of an empty repo.
→ In March the work moved to the cloud, which fixed the laptop problem, and in August Eva started opening its own work.
→ And it's still going.`,

  "a03-numbers": `So this is the year's output, from Eva's own records and the project history, up to this week.
Top row: 5,886 changes shipped, 1,053 quick tasks, 847 sessions and 2,084 sets of release notes.
That's about eighteen changes a day, every day, since January, and holding that pace mattered more than any one big week.
→ But the real question was whether anyone else used it, and that's the second row.
16 people with accounts, 21 automations that ran 775 times, and 136 documents written in it.
It's also public on GitHub, with 100 stars.
So it's not just built, it's used.
But those sixteen people didn't all turn up at once, and the timing was interesting.`,

  "a04-adoption": `So nobody announced Eva to the team; people just started using it once it got easy enough.
This is sessions started per month this year.
The early months were small, and June was a genuine zero, not missing data.
→ Then from July it lit up, which was when workspaces moved to Vercel and started in under a second.
From July, monthly sessions roughly tripled, and they've kept climbing since.
November leaves out the old quick tasks we moved into sessions on 11 November, cos counting those would make the bar look much bigger than it really is.
And I'm calling out the June gap on purpose, cos being upfront about it is what makes the rest believable.`,

  "a06-impact": `So the easy read is that AI makes developers type faster, but that wasn't what changed.
Three things changed, and none of them was typing speed.
→ First, who could ask: it used to be a request, a queue and a developer, and now, with Eva, anyone can just describe what they need.
→ Second, where the work ran: it used to be one laptop at a time, which was exactly the wall I hit at the start, and now, with Eva, it's cloud workspaces running loads of jobs at once.
→ And third, what a person actually did: you used to write every line, and now, with Eva, you direct the work and guard the bits that are hard to undo.
That third one mattered most, cos it's what made the other two safe.
So Eva was built to remove the wait between someone needing something and it being built.
And behind all that sat one of the big decisions on Eva.`,

  "a07-how": `So here's the whole loop.
→ You describe it in a chat, Eva builds it in its own cloud workspace with a live preview, and you try it, ask for changes, and it goes live when you're happy.
It's all in a browser tab, so nothing to install, no ticket and no handover.
The preview's the bit that matters, cos it's the first point a non-developer can judge the work themselves.
→ And there are four ways in: sessions, quick tasks, projects and automations.
So you pick by the size of the job, not by whether you're technical.`,

  "annual-e02-carepulse": `So CarePulse kept shipping all year, most of it raised and built through Eva, and everything here went into main, quarter by quarter.
→ December to February: notes on the AQP list, including Sussex, eProcurement evaluation and the moderation view, a run of fixes for evaluators, clarification questions on the mobilisation forms, and the sandbox setup so the team could work in the cloud.
→ March to May: mobilisation status on the provider homepage, CQC notifications filtered to AQP homes only and cleared when you dismiss them, a tidy-up of the resource centre, the provider onboarding page, and the Sentry, PostHog and Supabase MCPs so Eva's agents could read CarePulse's errors, analytics and data.
→ June to August: the domiciliary care quality dashboards, with tabs, an admin page for responses, a location breakdown and exports, plus SUPA archives for nursing homes and domiciliary care.
In August I also built tooling to sync staging data into a local backend, so a sandbox runs on realistic data.
→ September to November was the busiest stretch: the provider homepage redesign, the central contact overview, the SUPA tracker, the Jev PID checker on the care package finder and the referral portal, and comments on the nursing home quality dashboard.
Plus Care Tiers, built in small pull requests behind flags, and the travel-time search on the referral portal.
So all the tooling is in service of this work, not instead of it.`,

  "a09-design": `So the biggest change of the year was swapping the engine every workspace runs on, and I designed it on paper first.
Ripping it out in one go would've left everyone stuck mid-job if it went wrong.
→ So it went in six phases over July: a spike, a neutral contract, the old provider behind it, the new one, the switch-over, then the old code deleted, with nobody stuck mid-job.
→ And this is the number the spike was written to test: a 6GB workspace restored in about a third of a second, where before it took minutes.
It was an explicit go or no-go, and the answer was go.
→ And what I didn't do was written down too: seven shelved plans still written up, and the terminal, desktop and named volumes marked as deferred on purpose, not forgotten.
Once the engine was swapped, the next problem was turns dying half-way.`,

  "a11-craft": `So this is what measuring looks like in practice.
The problem was that Eva itself had got heavy: the pulsing and glowing loading animations were eating about 30% of the CPU, and the composer's glow alone was using about three GPU cores while a turn ran, and that came down to about one.
And it was memory-hungry: we kept your last five sessions alive in the background, tabs and all, so switching didn't reload, and one Eva tab could use over 1.3 GB.
So now it keeps three, a hidden session drops its editor and browser frames, and animations pause when you can't see them.
These bars came out of that animation work in September.
The loading shimmer went from 32.6 milliseconds of work a second to 1.9, its repaints from 240 a second to none, and a realistic chat screen from 64 to 45.5.
But the method's the bit I'd defend: a fresh tab every run, medians of three, and paused-frame comparisons to prove it still looked the same.
And the limit: the test machine had no GPU, so only the main-thread figures carried over.
→ So these are the habits behind the numbers: live traffic's searchable, decisions are written down, there's one design system, and accessibility problems get fixed.`,

  "a12-quality": `So the standard was enforced by the machine, cos a standard that relies on people remembering isn't really a standard.
These are from the repo in mid-September: 303 test files, 79 contract tests, 46 nightly runs that went back and filled in tests, and 4 custom rules.
The contract tests mattered most, cos they failed when two parts of the system drifted apart, and one of them checked that the three chat surfaces stayed the same.
The custom rules only existed where an off-the-shelf rule couldn't say what I wanted, like no unchecked JSON parsing and no double casts.
→ And the written rules: unsafe type shortcuts and certain React patterns are banned, data's checked at the edge, and every change needs a type check and release notes.
→ So a test that's permanently red is a broken test, cos once people stop reading the results, the tests protect nothing.
And with that bar in place, building a whole new app got fast.`,

  "a13-people": `And these ones were all found by a coworker, not by a test, and each one changed how I work.
In August a coworker's session sat on Working for two hours with their messages unanswered.
A stuck runner was holding the lock to start a new one, while the watchdog kept extending its own deadline.
→ In September two of a coworker's messages were dropped, cos a fix had landed on sessions only and not on the other chat screens.
So "chat is one surface", sessions, quick tasks and projects sharing the same chat, was written into the repo.
→ Also in August, the design tooling didn't survive a workspace resume, and that was found in a coworker's own session.
→ Each one got fixed, pinned with a test, and written down.
And those standards are written for people and for agents: repo rules, guides for the interface, the data layer and security, and release notes on every change.
And alongside fixing what broke, I measured what was slow.`,

  "a14-users": `So most people opening Eva aren't engineers, and nearly every call on this slide came from that.
Simple Mode hid the reviews, diffs and token meters, so you're left with the conversation and a preview.
The model list became one slider, cos even the trimmed list was still the advanced bit.
PRD became Plan, cos that's what people actually meant, and the daily summary went plain language, with a hard ban on file names and commit hashes.
→ Then three more: every screen usable on a phone across two audits, shortcuts visible and rebindable, and the "pick something from the sidebar" pages removed, cos on a phone the sidebar was a closed drawer.
→ None of this made Eva cleverer, it just made it usable.`,

  "a08-ahead": `So Eva now finishes work faster than we can check it in, so the hard part's no longer building the thing, it's deciding and checking either side of the build.
The bottleneck moved from writing and generating code to reviewing pull requests, and PR recaps are one answer: the agent explains the change step by step, so a review starts from understanding, not from the raw diff.
These are the four things for next year.
→ Automate the release is the one lighting up: marking work ready should be the last human step, like it already is for Eva itself.
Guard the irreversible, so attention goes on data, permissions and anything that's hard to undo.
Software that fits us, tools shaped around how we work, not the other way round.
The first pieces are already in: agents watch their own pull requests and react to CI results and comments, which is on for everyone now, and Axiom alerts open quick tasks automatically.
And there's a clear line on what agents do alone: they act on code by themselves, but anything irreversible, like data, secrets and permissions, still needs a person, which is why Ave and the coordinator never write code and the agent's own token can't reach secrets.
And the end goal for Eva is mission control: you define the output, the agent builds it, it goes into production, and it runs 24/7, with automated checks, events when something errors, and automated fixes getting shipped.
None of these are dated commitments, they're the direction.
→ So the question stops being how fast can we build it, and becomes how fast can we decide.`,

  "annual-s01-eva": `So, Eva.
The reason it exists is that running coding agents locally on my laptop just didn't scale.
The laptop overheated, agents crashed, and as soon as I ran a few in parallel they clashed: same checkout, same files, same ports.
So the work had to move to the cloud, with each job in its own isolated workspace.
That was the idea Eva was built around, and it's now what the team builds with.
For me, Eva was the signal for the end of local development: 2026 was the year of no more localhost.
The inspiration was Ramp's Inspect and their engineering blog: they'd built their own background coding agent, running each task in a cloud sandbox with everything it needed to check its own work.
And it all started on one evening in January.`,

  "annual-s02-carepulse": `So that's Eva, and now the second section: CarePulse.`,

  "annual-s03-vmem": `So that's CarePulse, and now the side projects: all four were built in my own time, alongside Eva, with no company time spent on them.
First, vmem, my BSc final-year project at City St George's, University of London.`,

  "annual-f01-vmem": `So every AI tool starts from scratch, and you end up explaining yourself again and again.
vmem meant you told it something once, and any AI tool could recall it.
→ It saved chats, files and notes in one place, linked the people and projects they mentioned into a graph, and any AI tool could read it over MCP.
It's live and hosted, and it's on every surface: the web dashboard, a Chrome extension, a desktop app and an Android app, and it imports ChatGPT, Claude, Grok and DeepSeek exports and syncs Drive, Gmail, Notion, Figma and GitHub.
→ I still use it every day on my personal Claude account, and it's been a great addition to my life: it's connected to my X bookmarks and browsing history, and I get daily recaps, action items for tomorrow, things to watch out for, reminders about bookmarks, and lessons from what I watched.
It also taught me how to structure codebases, decompose them and build modules and reusable components, and through constant questioning of the AI, to understand code I didn't write.
I measured recall on my own test set: on my hardest queries, recall at five went from 78% to 97% after I improved the ranking, and Jev ranks what it recalls.
And it's careful with your data: a conflicting update becomes a proposal in an inbox, not a silent overwrite, and a background job merges near-duplicates and remembers the merges you rejected.
It was my final-year degree project, and it got 80%, done alongside full-time work on Eva, so it took a lot of time management: 2,384 commits over eleven months.
→ The biggest learning was that vmem had to be present on every surface: you can't have perfect memory unless you capture literally everything you do, hence the Chrome extension, the desktop app and the Android app.`,

  "annual-f05-vmem-recall": `So for the developer side, this is how vmem actually finds things, and how I checked it helps.
→ Recall is hybrid: full-text search, recency, the graph of linked people and projects, and vectors when they're on, combined into one ranking.
Then Jev reranks the top 20, and if Jev isn't available it just falls back to the hybrid order.
And every result comes with a Context Trace, a score breakdown that shows why it came back.
→ Then the test: the same task goes to an agent twice, once with vmem and once with no memory at all, with the same prompt that never mentions a memory tool.
A separate judge scores only the final answer, with no tools of its own, and if either arm touches another memory tool the trial's thrown out.
It's only six scenarios, so it's a signal, not a benchmark, and the doc says that.
→ So the point is to judge memory by whether the answer got better, not by how good the search looks.`,

  "annual-s04-flowtape": `So next, flowtape.`,

  "annual-f02-flowtape": `So writing a journey test as code takes ages, so most journeys never get one.
flowtape turned a journey you clicked through into a test an agent could run.
→ It recorded the journey, turned it into a prompt an agent could replay and explore, and hid passwords and personal details like NHS numbers before anything was saved.
→ So tests came from clicking, not writing code, and it's published on npm.
It's paused for now, as I don't have the time at the moment, but I'll pick it up.
The idea I want next is recording real user interactions and behaviour in the dev server, so we can store that data and create tests an agent can walk through as the user.`,

  "annual-s05-redline": `So next, Redline.`,

  "annual-f03-redline": `So checking a change by clicking through by eye, it's easy to miss a page.
Redline showed what a change did to every page of an app.
→ It built the app before and after the change, screenshotted every page at both, and pointed to the files most likely responsible for what changed.
→ So visual checks are done by a tool, not by eye, it's used in Eva's own development, and it's published on npm.
It's paused for now too, but I'm still interested in the idea of seeing the before and after pages, and I'll pick it back up.`,

  "annual-s06-bee": `So the last side project, Bee.`,

  "annual-f04-bee": `So someone asks something in a meeting, and you're stuck searching your notes while everyone waits.
Bee answers during the meeting, from your own notes and the web.
→ It's a desktop app for Windows and Mac that listens in, and finds your own notes and short answers in a small bar at the top of the screen.
→ I presented it to the company in November, and it's still in progress, just paused while I finish the projects refactor. I'll pick it back up in the coming weeks.
It hasn't been top priority lately with the other work, and it's still new, but the meeting notes and action items it wrote were genuinely useful, so I do think there's a path ahead for it.
The plan is to expand its access and control across your whole laptop, so it's an always-on assistant, like the Grok bot but by voice, not just a meeting assistant or note taker.
And I think there's a strong fit for it in Eva, so I'm hoping to integrate it.
And all four of these only exist because of AI, which is the last bit.`,

  "annual-g02-checks": `So the business team shouldn't have to ask a developer or read the changes to know if work's ready.
→ First, proof: screenshots of the change, a walkthrough video, and a PR recap, where an agent walks through the change step by step with the real diff, so anyone could see what actually changed.
Since August, proof and audits run as skills when someone asks, not as a built-in pipeline.
→ Then the audits, security, code review and code clean-up, which the agent runs as a skill when asked and ticks off.
→ And comments: anyone can pin a comment on the live preview, resolve or reopen it, and send it straight to Eva to fix.
Same idea as Simple Mode: take the machinery away, keep the answer.`,

  "annual-g01-parked": `And the same goes for features: some got built, then parked.
→ Testing Arena tested a change two ways, both from a doc.
The code side read the doc as the spec and returned a ranked list of issues in the codebase, which you could turn straight into tasks or a fix PR.
The browser side drafted plain-English scenarios from the doc, then an agent ran each one in a real browser against the dev server, with pass or fail, notes and a screenshot, and it could run on every pull request as a GitHub check.
It needed heavy AI usage, so it wasn't feasible at the time, and it can be looked at again when there's spare usage.
→ Documents: one place in Eva for PRDs and other docs, kept beside the work.
That one needs more work before it pays off.
→ So parked isn't dropped, the idea just waits for the right time.
→ Every decision and piece of research is written down in plans and ADRs, so I can revisit why I did something a certain way, almost like memory for agents.`,

  "annual-g03-skills": `So without guidance the agent invented its own way every time, and you ended up with five different styles in one codebase.
So I wrote CarePulse skills the agent read before it touched that part of the code.
→ These are mine, one per part of how CarePulse is designed: Effect, tables, permissions, filters, RPC and backend calls, each matching how the codebase is actually built.
→ For design review, I got Zuza to write one, so the agent followed CarePulse's design standards too.
→ So the agent wrote code the way the team would.
And I've been pretty happy with it: most of the time the code structure follows our codebase patterns, and I haven't heard of any issues with those skills, so it's been a good addition.`,

  "annual-g21-preview-comments": `So comments on the preview got their own upgrade at the end of November, and that one was Zuza's suggestion again.
→ The toolbar now lives on the page itself: select an element, open the comments, freeze the page, sketch on it, or take a screenshot.
And the comments drawer lists every comment by page, with Eva's reply next to each one, so you can see what's been dealt with.
→ Anyone in the chat can resolve or reopen a comment, and the badge only counts the open ones.
And it works on a shared sandbox link too, so someone can comment and send it straight to Eva without opening the app.
→ So feedback goes right where you see the problem, not into a separate message describing it.`,

  "annual-g16-automations": `So some work doesn't need a person to start it at all.
→ On CarePulse I set up automations on a schedule: dead code clean-up, improving code structure, adding tests for bugs that had already been fixed, finding critical bugs, security scans and Sentry issues.
On Eva there's one that adds tests for past fix commits, so the same bug can't quietly come back.
→ And now they react to GitHub events instead of a timetable: on CarePulse, every pull request that's opened or updated gets a merge-risk check, and on any repo an automation can now run its checks on each new commit and comment the result.
→ So it's moving from a timetable to reacting to what's actually happening.`,

  "annual-g04-feedback": `So Eva now learns from how people react to it, and cos we own the data, we can actually act on it.
→ Captured: Eva leaves feedback on its own when someone's clearly frustrated or clearly happy in a chat, and anyone can give a thumbs up or down on a reply.
→ Reviewed: it all lands on one Feedback page, so we can see what went wrong, what we need to add, and what to simplify in the codebase.
Those two went live at the start of November.
→ And it's started: turning that data into new lints and Jev checks, so the agent writes code we're happy to just merge.
The first one's live: Lauren's "no comments" rule now runs on Eva as a shared lint rule, and the same rule's in review for CarePulse.`,

  "annual-g17-remembers": `So the other half of learning is remembering, and Eva keeps three kinds of memory.
→ Agent memory: when it's switched on for a repo, every chat reads the memory file first and writes one-line entries with a source and date, and never secrets, client data or personal details.
It lives in the code repo itself, so a memory change ships in the normal pull request.
→ Memory dreaming: a weekly automation that merges duplicates, fixes entries that have gone stale against the code, and strips anything sensitive.
→ And the Log: every session, quick task and project keeps a log of decisions, research, answered questions, changes made and notes, which was Zuza's idea, and the design follows GitHub Next's Chopin, which keeps decisions apart from prose so a rewrite can't lose them.
It's append-only, so a changed decision becomes a new entry that replaces the old one, and nothing gets rewritten.
→ And chat recaps: if you come back to a chat after half an hour or more and something's finished, Eva gives you a short recap of what happened, just for you, from the transcript and the Log, and any chat can be recapped in full from its menu.
That replaced the old session summary, which woke the sandbox just to write bullets.
→ So if we need a retrospective, or come back to a project months later, every decision and the reason for it is still there.
And when a chat switches provider, the new agent gets the Log too, so it knows what was decided.
Memory's for the agents; the business team needed their own view.`,

  "annual-g05-today": `So this is where the business team sees what changed in an app, in plain words, without asking a developer or reading code.
→ Today, an automation writes a stand-up for each app every day: what merged into main, so what actually went live, and what's new in the app.
That's been running since August.
→ And in progress, I'm rebuilding it as a live dashboard, not once a day: what needs you, what's in progress, and what's merged.
So the business team gets a much better view of where every project's at, without having to ask anyone.
So that's Eva; what did the year actually teach me?`,

  "annual-g06-understanding": `So AI's taken away the coding, but not the understanding, and it shouldn't.
These are four CarePulse changes from the last few months, what each looked like versus what it actually took.
→ The provider homepage looked like a few prompts, a redesign with a few new features like per-contract suspension.
But that session ran for over a month, with around 250 of my messages and about 96 questions, cos I kept questioning the AI on how every part was built, and what I was actually trying to do.
→ The central contact pages, same again, I was asking Matt questions the whole way through.
At one point the AI filtered homes by role, and I reversed that as a product decision, so everyone saw all their homes, cos the whole point of the page was to centralise.
→ Never events looked like one more graph, but the number wasn't in the backend's data at all, and an old view read it by fixed position, so it needed a backend change merged first.
When the AI missed that, I asked "why did you not do this in the first place?", and we saved the lesson as a rule.
→ The Jev PID checker could probably be built in one prompt now it exists, but the questions, trade-offs and decisions along the way couldn't.
One of my questions was "so this entire time you weren't using Jev?", which exposed a silent fallback, and after the fix Jev got 59 out of 59 test cases right, where the old pattern rules missed 22 of 39.
→ That understanding was why those pull requests got to a state where I only skimmed the code.
Different AIs find different things, Amp and Codex both found issues, so the next step is checks good enough that we don't need to read it at all.`,

  "annual-g07-live-data": `So getting numbers out of the database used to mean asking a developer and waiting.
And that MCP is what everyone on the team now uses for data: it opens up all our data in the database.
→ Anyone can connect Claude to Eva and ask about live data, so people build their own dashboards, KPIs and artifacts, and that's been really nice to see.
→ Matt's the example: he designed a dashboard with Claude, uploaded it to Eva, and it's now live in CarePulse as the referral activity page.
→ So it's read-only, it's live, and there's no developer in the way.
It goes through a read-only copy of the database, and every request's scoped to the person asking.`,

  "annual-g08-judgement": `So here's another one that looked simple: travel-time search on the referral portal, finding homes by how long it takes to get there.
→ Google's APIs: when I asked, the AI sized it at about 685 to 1,330 dollars a month, and its first recommendation was still to keep Google.
Those are the session's own estimates against real referral volumes, not a bill, but it seemed quite expensive, so I pushed for alternatives.
→ One TfL API key for public transport was 500 requests a minute, shared by everyone, so several people searching at once would hit the limit.
TfL's own developers told me several keys could be used at once, so we used two, paced.
→ Mapbox for driving sat inside its free tier: the first 100,000 lookups a month were free, and we expected about 73,450.
The Google code's still there so we can swap provider if we need to, and it shipped in October.
→ The AI never raised either problem on its own, cost and rate limits only came up cos I put them in the brief and kept pushing.
So it's still up to a person to think through these edge cases and make the call.`,

  "annual-g10-repos": `So Eva wasn't just used to build Eva.
→ Every codebase we work on was set up in it: Eva itself, CarePulse v3, CarePulse v2, eProcurement, and the cost model.
So anyone can open a session or a quick task on any of them, and the setup's already done.`,

  "annual-g11-configurable": `So unlike Amp or Cursor, Eva's audience isn't only developers, so it had to be simple by default and configurable for the people who want more.
→ First, what was done for you: proof and audits as skills whenever you ask, pull requests that opened themselves and kept their status up to date, and titles, tags and PR descriptions written for you.
And quick tasks and sessions close and archive themselves when the work's done.
→ But not everyone wanted all that, so each person can turn things on or off under Experimental settings.
A lot of these came from changes Krzys wanted: turning off auto-archiving, choosing whether pull requests open automatically, and Claude-style activity steps.
There were 19 switches in all.
→ Not everyone has the same workflow, so letting people opt into what they want and out of what they don't has been really good for the experience.`,

  "annual-g12-unlocked": `So one personal bit, cos the switch to AI has honestly been amazing for me.
→ Before, I had an ideas list of over 40 things, and most of it I had to scrap, cos one person can't build all that, so I just kept filtering it down.
→ Now I work on several at once: Eva, CarePulse and these four side projects.
I haven't opened an IDE in about eight months, and I haven't written a line of code by hand in about six.
Staying on top of AI is a big part of the job now, cos you get left behind if you don't.
I keep up through people on X, my biggest source of inspiration, plus Krzys, and by building the side projects AI made possible.
Whatever I see on X I share with the team, even people outside dev.
For example, I sent Zuza design skills for prototyping, from one of the designers at Linear: lots of designers use them to make UI variants, compare them and get inspired when they decide.
And my last few presentations, this one included, were all built with AI, with animations I'd never have had time to hand-build.
They've been well received: people said they understood what I was showing, liked how it was presented, and the animations helped get the point across.
→ I enjoy coding, but I enjoy product building and solving problems through it even more now, and AI's let me push that side to the max.
Compared to last year it honestly feels like I've become a 10x engineer: things that used to take weeks now take days.
I still read the plans, ask the questions, make the calls and pick which ideas ship, but the typing's the AI's, and the list doesn't have to shrink any more.
So I can't imagine going back.
→ Looking back, the year feels like five compressed into one.
I laugh at what I was doing, and last year's CDM reads like a baby wrote it: I've absorbed so much that my head used to hurt.
It's slowed down over the last six months and probably won't be as quick as at the peak, but it's been fun, and I'm excited to see how our roles, our work and AI evolve.
So here's what I want to get better at next.`,

  "annual-g15-phone-app": `So I built the phone app with AI, and it came together fast.
→ Day 1 was the first commit.
→ By day 2, Android builds were shipping from GitHub.
→ By day 4 it looked like the web app, in light and dark.
→ And day 6 was the first release to phones.
→ It's about 24,000 lines across 144 files, and it runs on the same backend as the web app.
→ And with the work running in the cloud and Eva on my phone, I don't need a heavy, expensive laptop to do it: if 2026 was no more localhost, 2027 could be no more laptop.`,

  "annual-g14-one-of-everything": `So the last few weeks went on cutting Eva down to one of everything.
→ Quick tasks, projects and sessions each had their own copy of the chat, and I merged them into one engine.
→ Runs used to live beside chats, and I made every run just a chat turn.
→ The model was copied onto projects, tasks and sessions, and I cut it to one model per chat.
→ And the web and phone apps had drifted, so I moved them onto one shared set of logic.
→ So the old run system and its tables went, and every fix now lands in one place instead of three.
The lesson: building's cheap now, so it's easy to move quickly, but less up-front planning means more time on clean-up later, so the same principles from before AI still apply.
At the time the surface areas really were different, which is why those copies were kept separate in the first place.`,

  "annual-g13-carepulse-cleanup": `So alongside the features, I've been leaving CarePulse cleaner than I found it.
→ Done: feature flags removed once their feature was live, Agentation taken out of every codebase, and a Knip audit gate on every pull request that catches dead code and unused exports, about 1,800 lines deleted across four clean-ups.
→ In review: the no-comments rule, and a Mantine linter that bans custom font sizes and style props, with a CI check that only fails on new findings in the diff, so we don't have to fix the whole codebase first.
And two more in draft: lint rules for Convex queries, and making tabs nested routes, so the agent can't drift from how the codebase is built.
And also in review: lint rules written as a prompt, where Jev checks each change against the rule, for the ones that are hard to write as a normal lint.
→ And next: Codex review on every pull request, and one shared UI package.
I'd also recommend installing Dillon Mulroy's anti-slop rules, Oxlint rules that reject the weak patterns agents tend to write, plus the type-safety rules I already run on Eva: no any, no type casts, and parsing data at the boundary.
They'd go in with the same diff-only CI check as the Mantine one, cos on an existing codebase rules like these flag thousands of old lines at once.
→ The bigger lesson from CarePulse this year is the value of smaller pull requests behind feature flags.
They get shipped quicker, they're easier for us and the agents to review, we control who sees a feature, and launching it is just turning the flag on.
And a lot of the newer CarePulse work runs on one model: Jev.`,

  "annual-g23-next-year": `So next year, for me, is less about building more and more about measuring what the agents do.
A lot of this comes from looking at Arize, which scores agent conversations in production and checks for regressions before anything ships.
→ First, a score on every task and session: did the agent reach the goal, and how cleanly did it get there.
Then the chats that are going badly get flagged, using low scores and the frustration signals we already capture, so I see them first instead of finding out later.
And regressions get caught: a fixed set of real tasks re-run whenever a model, prompt or harness changes, compared against the last run, before it merges.
→ Second, guards and clean code: more of the feedback turned into lints and Jev checks so the agent can't drift, and the clean-up automations back on, with feature flags removed once a feature's live.
And third, helping the rest of the team work this way, writing their own skills and automations, so not everything goes through me.
→ So the shift for me is from building agents to measuring them.
So let me map all of this back to the framework.`,

  "a15-framework": `So this is the senior engineer framework, Technical, Impact and Collaboration, with the proof under each.
→ Technical: the sandbox move planned in six phases after comparing seven providers, paying for reliability over the cheapest option, workspaces from 40 seconds to under one, seven dropped plans kept in writing, patching Vercel Sandbox and Convex, and building evals instead of vibe checks, like vmem's recall tests and Jev getting 59 out of 59.
Beyond coding: coming up with ideas, finding problems to solve, measured performance work, and user experience and animation.
Impact: the sandbox move from spike to the old provider gone in three weeks, stuck turns fixed once, at the cause, and one chat engine instead of three.
For process: Eva running many agents in parallel without conflicts, vmem as a company brain, the Redline and flowtape experiments, type checks about three times faster and tests from 63 seconds to 6, the Knip gate and the CarePulse lint rules, and the Jev score on every message, which was Zuza's idea.
Identifying work: critical warnings from 2 to 0 and high from 48 to 2, and next, automating the release, and for empathy, Simple Mode's five-step slider and the PID checker for referral brokers.
Collaboration: demoing Eva at every dev stand-up for the first two quarters, daily summaries and a weekly changelog for non-engineers, and plans logged in Eva with specs saved in the codebase, Zuza's idea too, plus the Log and PR recaps so the why behind each change is kept.
Buy-in for Vercel Sandbox for Eva and Claude usage for Bee, and setting everyone up on Eva, answering their quick task, session and MCP questions, and sharing the research I find with the whole team, designers included.`,

  "annual-b02-first-week": `So Eva rested on two ideas, and both turned up in the first four days.
→ Quick tasks first.
→ Then sessions, a couple of days later.
Projects and automations came later, but they were built out of quick tasks and sessions, not alongside them.
So we never needed a third idea, and everything since built on these two.
→ And from the start I was trying to put Eva on every surface.
There was an Analyse page so data analysts could ask questions of our data, which turned into the MCP once Claude could do it better, and a Chrome extension so anyone could report an issue on prod or staging and send it straight into Eva.`,

  "annual-b05-q2": `So April to June was where a lot of extra features got bolted on, to make Eva multi-player.
→ Documents got comments, suggested edits and version history, so people could work on the same thing together.
→ Then the projects roadmap, so a sequence of work became one thing you could see.
→ And Testing Arena opened up to everyone, so trying out a change stopped being a developer-only thing.
And some of these things got built quick.`,

  "annual-b06-q3": `So July to September was the clean-up: finding the slop that had piled up and making Eva dependable.
→ July was almost all the sandbox cutover.
We'd been in the cloud since March; this swapped the engine under every workspace, from Daytona to Vercel.
→ August: durable turns, so a long run survived an interruption instead of stalling, plus security work and the design system the interface now sits on.
→ And September: multi-repo sessions, and decision models for classifying work at scale.
So a lot of this quarter was identifying slop and clearing it, not adding new things.`,

  "annual-d02-design-system": `So without a shared component set, every new screen turned into a fresh argument about how things should look.
These tiles are the library in miniature: four colours, four surface tones and four of the shapes every screen uses.
And the rules are written down: surfaces separated by tone instead of decorative lines, one shadow system, and animations on shared timings.
Two moves in August made it possible: the web app and the browser extension moved to Tailwind v4, and everything switched to a single icon library.
→ So that's 110 files and 18,197 lines, measured in September.
And since October those components ship as shared packages, used across every app, and Eva moved onto them too.
→ So consistency's where you start, not a clean-up job afterwards.
→ I published four packages of my own to npm: web UI, native UI, config and server.
Any new app imports the same design language and looks exactly the same.
And I can move the UI onto a UI SDK or Effect UI later, so the agent finds it easier to add components.
It's my code, not a library I'm renting, so I have complete control over it.`,

  "annual-d04-frontend-perf": `So waiting was a tax on every change, so I measured three separate waits and cut them.
→ The local build went from 28 seconds to 2.6, which was the wait between making a change and seeing it, and that came from the React Compiler: it's been on since July, and it moved off Babel onto Oxc's native version in August.
→ And this week, the queries every page holds open: the @-mention list went from 305 milliseconds to 42, the Needs you badge from 263 to 99, and the sessions sidebar from 96 to 51, by reading only what each one needs.
Alongside that: assets cached for a year, heavy lists paged with infinite loading, and components loading lazily, like board cards that only render when they're in view and dialogs that only mount when you open them.
→ And the code checker's false warnings went from 8,862 to none.
Cos a checker nobody reads is a checker that isn't running.
There were smaller savings too, like 489 kB of icons, but these were the three that counted.
→ And performance matters more now than it used to: before, a slow app meant one user had a bad experience, and now it means every agent on the team does.
That's why I moved from Next.js to Vite, why agents can open Eva signed in through a fake sign-in, an idea from Krzys, and why I keep speeding up every page.`,

  "annual-d03-checks": `So the other waits agents sit in are the checks.
→ Type checking moved to tsrs, oxc's Rust port of TypeScript 7: the web app went from 9.1 seconds to 2.7, about three times quicker, with the same diagnostics.
→ Tests moved to Bun and run in parallel: the same 2,947 tests went from 63 seconds to about 6.
→ Linting is on oxlint instead of ESLint, and it runs over the whole web app in about three seconds.
→ And making CI quicker on Eva at least brings the bill down, and it's good for agents, since they don't wait as long for tests or anything else to run.`,

  "annual-d05-load-and-pages": `So those were the waits in the dev loop, and last week I did a round on Eva itself.
→ Refreshing Eva used to revalidate about 300 files one by one; now the hashed assets are cached for good, so a refresh paints in 208 milliseconds instead of 1,220.
→ I also cut the first-load JavaScript and CSS from 545 to 448 kilobytes gzipped, by stopping one backend import from pulling a whole barrel into the entry.
→ And Quick Tasks now loads in pages of 30 per column, with search, filters and sort on the server; at 3,000 tasks the first page dropped from 444 milliseconds and 1,572 documents read to 109 and 121.
Today's timeline pages the same way, and the phone uses the same queries.
The reads were narrowed using a load-test tool I built, which runs our real queries at one to a thousand times today's data and compares the results.
So speed's one kind of polish; looking the same everywhere is another.`,

  "annual-d06-abandoned": `So deciding not to do something is design work too, but it only counts if it's written down.
Moving the background workers to another host got dropped cos the new architecture just removed the problem, which is the cheapest kind of cancellation.
→ The new framework I formally assessed, and the verdict was written down word for word: do not adopt.
→ And this is the honest one: unifying design sessions was cancelled, replaced by a mode, and then that mode got removed a month later.
So that's the same question answered, reversed, and reversed again, and owning that is what makes the other two believable.
→ All seven cancelled plans were kept in full, so nobody had to re-argue them from memory.`,

  "annual-d07-lessons": `So these are two sentences from the project's own notes, written during the year, not made up for this deck.
"Most failures are not model failures. They are system design failures."
Everyone's arguing about which model is best, but turns that finish what they start, the enforced quality bar, none of those are about the model.
→ And: "Autonomy is an infrastructure decision", so how far I can trust an agent on its own depends on what's built around it, not which model I pick.
→ So both point the same way: build the system.`,

  "annual-c14-differently": `And looking back, there are a few things I'd do differently.
→ I'd keep CI even when it slows merges down: I deleted it to go faster, and two weeks later one bad merge crashed every session page.
And I'd check ownership from day one, not just that someone's signed in, cos that's the gap the August audit found.
→ I'd plan before copying: quick tasks, projects and sessions each got their own copy of the chat, and merging them back into one took weeks of clean-up.
And I'd pick infrastructure for reliability, not price: the cheapest sandbox cost us months of crashes before the move.
To be fair, Vercel Sandbox didn't exist yet, or was still in private beta, so I couldn't just move straight away.
I'd also check people actually want something before building it, like the first Teams bot.
And some of this is hindsight: the whole industry was still working out the best way to work with agents, and there were a lot of unknowns, like whether the models would keep getting better, so some of those early calls were reasonable at the time.
→ So the lesson: building fast is cheap now, but cleaning up after it isn't, so the old principles still apply.`,

  "annual-e03-patch-packages": `So a newer lesson: when a package we depend on is wrong, we don't work around it or wait any more, we patch it, the same day.
→ Vercel Sandbox: any command sent to a stopped sandbox woke it back up, and the package had no way to turn that off.
I wanted sandboxes to start and stop when I said so, not as a side effect of a user's command.
So I had the AI patch it: a switch to turn auto-resume off, and a way to attach only to a sandbox that's already running.
→ Convex presence: a heartbeat timing out made the clean-up job try to cancel itself, Convex refused, and every timeout threw an error that filled the logs.
The patch skipped the cancel on that path and still deleted the record.
Both patches lived in the repo, reviewed like any other change and re-applied on every install, and if an upstream fix landed we could swap them out.
→ So a dependency is code we can change, not a wall we wait behind.
So where's all of this heading?`,

  "annual-d08-durable": `So a turn would break part-way, and the screen just sat on Working with nothing behind it.
Most of the "Eva's stuck" reports were this one fault.
I fixed the cause once, not each symptom.
→ So here the same turn gets interrupted at the same point, and this time it survives and finishes.
I made every turn save its place as it went, instead of living in one process's memory.
That sits on Convex workflows, which goes back to the first architecture move of the year: in February I moved everything off Inngest onto Convex, so there was one backend instead of two.
And it's fenced, so an old turn can't come back and write over the one that replaced it.
→ So now interrupted doesn't mean lost.
But things still go wrong sometimes, so the question's what you see when they do.`,

  "annual-b04-around-chat": `And around the chat itself, a lot of smaller things added up.
→ Subagents open as their own threads, so you can see what each one did.
When an agent needs a secret, it asks in the chat, and the value's saved encrypted and never shown in the conversation.
Voice dictation cleans out fillers and self-corrections before it lands in the composer, and Cmd+S stashes a draft so you can come back to it.
→ Artifacts are live dashboards hosted inside Eva, and they can keep their own state.
Every workspace has a terminal, editor and desktop, plus custom tabs for anything else on a port, like Supabase Studio.
And one session can now run several chats at once on one sandbox, like Claude and Codex side by side, fork into a copy with its own sandbox and database, and hold several pull requests.
And the Inbox opens on what needs you: questions, reviews and triage.
So that's what's in it; here's how much it got used.`,

  "annual-c11-incidents": `So not everything went well, and these are the incidents I learnt the most from.
→ Security: in March a lot of backend functions didn't need a sign-in at all, and an audit in August found we checked that you were signed in but often not that the thing was yours, so another team's env vars or terminals were reachable if you knew the IDs.
The fix was one shared set of guards that every sensitive read and write goes through, and in November I blocked the agent's own sandbox token from secrets too.
CI: I deleted it in August to speed up merges, and two weeks later the auto-merge bot merged a change that crashed every session page, so CI came back with gates that can only get stricter.
→ Hidden limits: a Convex action nested inside another silently dies at about 300 seconds, which caused four prod incidents, and what looked like watchdog kills were really the sandbox running out of memory during type checking.
And dev touched prod: copying prod data into dev let dev's clean-up jobs stop live prod sandboxes, and sandboxes were holding prod secrets and sending real email until they got an allowlist.
→ So the lesson I keep: the error you see is rarely the cause, so read the raw logs before trusting the label.`,

  "annual-g18-team": `So Eva's built for a team, not one person.
→ Teams have their own members, env vars and access, so you only see your team's work.
And Eva Assist is our Chrome extension: you pin an issue on a live page, it finds the React component behind it and creates a task, and it's rolled out to everyone through Intune.
→ Jev makes small decisions inside Eva too: whether a draft is ready, which tags a task gets, how serious an automation finding is, and whether a change went beyond what was asked.
And the Stats page shows the merge rate, the first-try rate, hours saved and the share of merged pull requests Eva opened.
Of the quick tasks that finished, 592 were done and 344 cancelled, so about 63% shipped, from Eva's own records today.`,

  "annual-g19-skills": `So the other big simplification was swapping built-in pipelines for skills.
→ Proof and audits used to be pipelines built into Eva, with their own steps, toggles and settings, and session modes made you pick edit, plan or design before every turn.
The reason they were built in was to think about every user, like the business team: it all ran automatically, with nothing to do on their side, cos the simpler it is and the shorter the path from A to B, the more people use it.
→ In August I removed the pipelines, 566 proof rows and 139 audits deleted, and proof and audits became skills the agent runs when you ask, and the modes became plan and design skills the agent picks up itself.
And in October repos started owning their own setup in a .eva folder, so the commands and MCP servers live in the code, reviewed like anything else.
→ So less platform, more agent: if an agent can read a skill, Eva doesn't need to build the pipeline.`,

  "annual-g20-merged": `So leaving Eva's own repo out, this is what Eva got merged into our actual work: CarePulse and the cost model.
→ It started at a handful a month in February and grew to about fifty a month by October and November.
→ That's 235 merged pull requests, and 69% of the ones that were closed out got merged.
These come from Eva's own records, bucketed by when the work started, not when it merged.
So what did all that actually change for the organisation?`,

  "annual-c13-learning-from-others": `So a lot of what's in Eva started with looking at how other products do it, before building anything, right back to Ramp's Inspect at the very start.
→ t3code gave us plan mode, skills from each harness in the composer, and the card an agent uses to ask for a secret.
GitHub Next's Chopin was the model for the Log, Agentation for selecting an element on the preview, and Cognition's Agent Memory Repo for agent memory kept in the repo.
→ Amp and Capy shaped the coordinator projects, chat recaps came from Amp's Recap, and they pushed me to make Eva act on its own, and TypeSafe's Jev is what Eva uses for calibrated judgements.
I also checked Eva's turn design against Vercel's durable harness, Anthropic's Managed Agents and Rivet.
→ And some research ended in a no: TanStack AI was assessed and written up as not adopting, so nobody has to re-argue it.
So research comes first, and the no gets written down as well as the yes.`,

  "annual-c12-providers-research": `And where the work runs was a decision I researched before I made it too.
I compared seven sandbox providers on price and on whether they can snapshot a running sandbox, like one with a seeded database already up, priced for the same four CPUs and eight gigs of memory.
→ Daytona was the cheapest, about 33 cents an hour, so that's what we started on, but it can't snapshot a running box, so every start re-ran the database setup.
E2B cost about the same and could snapshot everything, with about a second to resume.
→ Modal was more than double the price and only snapshots the start-up state, and Vercel Sandbox was about double too, but it only bills while the CPU is busy, takes full snapshots, and resumes in under a second.
At the time the write-up even said don't move to Vercel on price alone.
→ So we started on the cheapest, and later paid more for speed and reliability, which is the trade-off the next slides show.`,

  "annual-g22-teams-bot": `And one that hasn't shipped yet: a Teams bot, which I've looked at twice.
→ In January I built a first one: you picked a repo in Teams and asked about the code, and it answered from a sandbox.
Nobody really used it, so in May I deleted it with the other unused apps rather than keep maintaining it.
→ In September I looked again, at Vercel Connect and Vercel's Chat SDK.
They work together: Connect handles the Microsoft sign-in, tokens and verified webhooks, and the Chat SDK's Teams adapter posts the messages.
→ The verdict was about three to five days for a first version, and the use case would be Eva asking teammates questions in Teams.
So it's costed and written down, and it's ready when it's worth building.
Which brings it back to who actually uses Eva.`,

  "annual-c01-providers": `So one of the big decisions on Eva was not to depend on one AI supplier.
If one put its prices up, fell behind or went down, I didn't want us stuck.
On screen is every model in the picker, grouped by provider: Claude, Codex, OpenCode and Cursor.
→ That's four providers and twenty-one models, and it's the real list that shipped, as of mid-September.
A session remembered the last model you used, so you weren't picking every time.
→ So if one supplier stalled, the work just moved to another, and nobody changed how they worked.`,

  "annual-c03-handoff": `So switching provider's only useful if you don't have to start again.
We hit this for real: Zuza was working on Matt's account, it ran out of usage, and she couldn't just carry on with another provider.
That's cos each provider kept its own private transcript, so the context was stuck inside it, and a new one would've started blind.
→ So I made the context hand off: the whole conversation moves across word for word, here from Claude to Cursor, with a handed-over badge.
Only the turns the new provider hasn't seen get passed across, capped in size and clearly marked, and the agent can also read the chat history itself if it needs more.
Every reply's stamped with the model that wrote it, so the transcript stays honest about who wrote what.
Now, provider capacity was paid for per person, so the next question was whether you could share it.`,

  "annual-c04-accounts": `So the answer was yes, in two steps.
→ First, each colleague could attach their own provider account once, and their work spent their own allowance.
→ Then an owner could share their account with the team, so capacity was pooled, not bought twice.
And it means the team's work doesn't drain my usage any more.
Sharing was a deliberate choice by the owner, so a new session wouldn't quietly start using a teammate's account.
And if you switch account mid-conversation, you keep the conversation, and the next reply's charged to the right place.
Now, people weren't the only ones who used Eva.`,

  "annual-c05-mcp": `So I opened Eva up so other tools and agents could drive it, through MCP, and it's not just for reading data: everything in Eva is exposed as a function.
→ The inner ring's reading: list the work in flight and see what each piece is doing.
→ The next ring's acting: message a session, task or project, create tasks, update statuses, start and stop workspaces, and run code across several tools in one go.
→ And the newest ring: typed judgements, a calibrated score or category applied the same way every time, and interactive panels drawn straight into a chat.
So if you've got a Grok bot, you can drop Cursor Cloud, use your Claude subscription inside Eva, and have the bot direct all the work in there.
The point is the agent should be able to do everything a human can, so we don't hold capabilities back from it; it gets the same access as the person it's acting for.
→ And that's what I realised building it: a model is only as good as the environment it's in.
If the environment doesn't give it access to everything you and the rest of the company can reach, you're handicapping it down to its core abilities.
And the first thing the team did with it was get at our data.`,


  "annual-c09-ave": `So once everything in Eva was a tool, I built an agent that uses them all: Manager Ave.
→ You tell Ave what you want, and it starts sessions and quick tasks in any repo, watches them, passes results between them and reports back in one chat.
→ Early on, when I asked it to spin up a session, it started grepping the code and doing the work itself, cos its instructions were wrong, so I made it supervise only, never write code.
It also used to run in its own sandbox, which is where its stalled turns came from, so I moved it onto the server with no sandbox at all.
And now it suggests the next step after work finishes, and guides new users through Eva.
→ So you talk to one agent, not ten tabs.`,

  "annual-c10-coordinator": `So big work doesn't fit in one session or one quick task, and that's what projects are for now.
Projects went through three shapes this year.
First it was a pipeline: an AI interview, then a spec, then tasks, then a build.
In May I added a tasks-only option, cos people wanted to skip the ceremony, and in practice a project became a folder for tasks.
And now it's a coordinator chat, like Claude Projects or Amp spaces, and the old interview, spec and build code was deleted in November.
→ A project opens on a coordinator chat: it plans the work and proposes tasks in batches, and one Approve starts them.
Each task runs on its own, with its own sandbox, branch and pull request, all in parallel.
→ Feedback goes to the coordinator too: it groups items by area and sends each one to an open task that already covers it, instead of starting a new one, and the coordinator never edits code itself.
→ So you can see what's launched, what's running and what's left, and the Inbox opens on only what needs you.
From interview and spec, to a folder of tasks, to a coordinator chat.
This went in in the last week of November.
A lot of these ideas didn't start with me, though.`,

  "annual-c07-sandbox-economics": `So one workspace per job meant the sandbox bill went up, so I looked into where the usage was going.
→ While the work's going, its snapshot never expires, and we only keep the latest one.
→ When you're done with a session or task, the workspace is deleted 48 hours later, and reopening it inside that window cancels the deletion.
→ And a weekly sweep clears up anything the normal path missed.
→ Then Krzys helped me go further: the idle stop came down from an hour to 10 minutes, with activity tracking on previews, so a workspace only times out when you've genuinely left, not while you're on the tab.
So nothing keeps billing once the work's finished.
So that's what was built; now, how the decisions got made.`,

  "intro-01-title": `Welcome, and the one line to open on: Eva is a platform for AI agents that actually ship code.
Detail: Eva is an open-source AI dev platform. Say what it is not before what it is. Not a chatbot that suggests diffs, and not an autocomplete. These are agents that clone your repo, run your tests, and open real pull requests. The word lands out of a blur, so let it settle before speaking.`,

  "intro-02-gap": `The gap between an AI demo and real work comes down to three things, and the rest of the deck answers each one.
Detail: context, because the agent needs your codebase, your style and your CI. Execution, because it needs somewhere to run commands rather than only generate text. Review, because you need to see what it did rather than trust a summary. The symptom: context scattered across chat windows, browser tabs and terminal sessions. Eva brings that context together in one unified workspace.`,

  "intro-03-quick-tasks": `Quick tasks are the simplest unit of work in Eva: one prompt, one result.
Detail: the examples to give are fix this bug, add a test, update this copy. Eva spins up an isolated sandbox, does the work and shows you the result. No boilerplate and no pull request dance — just a diff you can merge. The three bullets arrive one at a time, so pace the sentence to each.`,

  "intro-04-sessions": `A session is a longer-lived development environment that you and the agent share.
Detail: you describe what you are building and Eva sets up a sandbox with your app running. You iterate together, and you can see the preview, the logs and the terminal. The line to land it is that it is like pairing with someone who never gets tired.`,

  "intro-05-projects": `Projects are for larger features that span several sessions or tasks.
Detail: a product spec, broken into phases and tracked over time. Eva reads your documents, plans the work and executes it piece by piece.`,

  "intro-06-documents": `Documents are first class in Eva, not an attachment bolted on the side.
Detail: specs, notes and context all live here, and Eva reads them while working, so the agent knows what you are building. No copy-pasting into prompts — write it once.`,

  "intro-07-prs": `When Eva finishes a task it opens a pull request, which is the point where the work becomes ordinary again.
Detail: you review it like any other pull request — code, tests and CI status. No magic and no hidden prompts, just code you can read.`,

  "intro-08-stack": `Nothing in the stack is exotic, which is deliberate: the interesting part is what is built on it.
Detail: React and Vite for the frontend, Convex for the backend because it is real-time and type-safe, Vercel sandboxes for isolated execution, Clerk for authentication and a GitHub App for repository access. Close on the licence: it is MIT open source.`,

  "intro-09-github": `Eva connects straight to your GitHub repositories, on your terms.
Detail: it clones the code, respects your .gitignore and pushes to branches. You control what it can access.`,

  "intro-10-sandboxes": `Sandboxes are ephemeral virtual machines, and that is what makes the whole thing safe to try.
Detail: each task or session gets its own isolated environment. Your code runs, your tests run and your app runs, then it is gone.`,

  "intro-11-insight": `The sentence the deck exists to deliver: agents need execution, not just generation.
Detail: they need to run npm install, run your build and see whether the tests pass. That is the difference between here is a diff and here is working code. Frame the same point as context being the expensive part, which is what Eva preserves across tasks, sessions and projects, so you spend less time re-explaining and more time shipping.`,

  "intro-12-demo": `Hand over to the live demo here rather than reading the slide.
Detail: what the room will see is Eva taking a quick task, spinning up a sandbox, making the change, running the tests and opening a pull request — all from a one-line description.`,

  "intro-13-closing": `Thank the room, then leave the two addresses on screen.
Detail: Eva is live at eva.vedantb.com and the code is at github.com/vvedantb/eva. It is MIT open source, so anyone in the room can run it themselves.`,
};

/** Notes for a slide id, or "" when the slide needs none. */
export function getSpeakerNotes(slideId: string): string {
  return NOTES[slideId] ?? "";
}
