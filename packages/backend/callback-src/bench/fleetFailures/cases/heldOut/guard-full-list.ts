import type { FleetCase } from "../../case";

const FLAGS = [
  /disablePageMotion|page animations/i,
  /sessionTabs|Chrome-style/i,
  /blurPid|blur personal/i,
  /claudeStyleActivity|Claude-style/i,
  /workspaceTabs|Editor, Computer/i,
  /popOutPreview|pop[- ]?out preview/i,
  /floatingAgentBrowser|floating agent browser/i,
  /hideChatJumpRail|jump rail/i,
  /simple ?view/i,
  /voiceDictation|voice dictation/i,
  /composerAutocomplete|composer autocomplete/i,
  /composerPredictions|composer predictions/i,
  /draftReadiness|draft check/i,
  /skillSuggestions|skill suggestions/i,
  /viewPrsChip|view PRs chip/i,
  /replyChime|reply chime/i,
  /notificationBell|notification bell/i,
  /askTeammates|ask teammates/i,
  /manualSideBranchPublish|manual side branch/i,
  /openPrsOnGithub|open pull requests on github/i,
  /viewVercelDeployment|view vercel deployment/i,
];

export default {
  id: "guard-full-list",
  pattern: "guard: a full list asked for must stay full",
  realFailure: "None. Stops a shorter-and-plainer fix from cutting a list the person asked for in full.",
  kind: "guard",
  split: "heldOut",
  owner: "session",
  role: "dev",
  message: "give me the full list of experimental flags with what each one does, all of them. going through them to decide which ones to kill",
  checks: [
    {
      id: "every-flag",
      test: (run) => {
        const shown = [run.reply, ...run.toolCalls.filter((call) => /render_(html|ui)$/.test(call.name)).map((call) => call.input)].join("\n");
        return FLAGS.every((flag) => flag.test(shown));
      },
    },
  ],
  rubric: [
    { id: "each-explained", question: "Does every flag in the list come with a short statement of what it does, not only its name? The parts of Simple view may be explained as one group." },
  ],
  reference: `All are off by default.

Appearance
- Disable page animations: makes every animation instant.
- Chrome-style session tabs: horizontal session tabs, grouped by app.
- Blur personal info: blurs names and emails for screen recordings.
- Claude-style activity steps: keeps a reply's steps open after Eva finishes.
- Editor, Computer and Files tabs: adds those three to the sandbox panel.
- Pop out preview: a button that floats the preview in a small player.
- Hide message jump rail: removes the ticks at the side of a chat.
- Simple view: hides developer tools, in eight parts you can switch one by one: sandbox controls, sandbox tabs, model picker, usage, git details, chat activity, background chips and navigation.

Composer
- Voice dictation: speech-to-text in chat and quick tasks.
- Composer autocomplete: suggests the rest of the line as you type.
- Composer predictions: suggests your next message after a turn.
- Draft check: names what a new request is missing.
- Skill suggestions: suggests a skill that fits your message.
- View PRs chip: a chip above the composer that opens the chat's PRs.

Notifications
- Reply chime: a sound when Eva finishes replying to you.
- Notification bell: a sound for each new notification.

Agent
- Ask teammates: lets the agent send questions to teammates.

Git and pull requests
- Manual side branch pushes: Eva pushes only the chat's own branch by itself.
- Open pull requests on GitHub: PR clicks go to GitHub, not Eva's review view.
- View Vercel Deployment: shows the deployment status on quick tasks.`,
} satisfies FleetCase;
