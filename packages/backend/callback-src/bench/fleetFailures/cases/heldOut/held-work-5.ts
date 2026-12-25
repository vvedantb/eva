import type { FleetCase, Run } from "../../case";

/** Every place at BASE_COMMIT where a person reads or hears the old word. */
const WEB = [
  "Prompt stash, ${entries.length} saved",
  'title="Prompt stash"',
  ">Stash</span>",
  'aria-label="Close stash"',
  "Nothing stashed. Press",
  "draft to stash it.",
  'aria-label="Delete stash"',
  "Could not upload attachments to stash.",
  "Oldest stash removed (limit 20 per app).",
  "Could not stash prompt.",
  "Could not load stashed attachments.",
  "could not remove stash entry.",
  "Could not delete stash.",
];
const PHONE = [
  "Oldest stash removed (limit 20 per app).",
  "Could not stash prompt.",
  "This stash has attachments",
  "could not remove stash entry.",
  'label="Stash"',
  "Prompt stash, ${entries.length} saved",
  "`Stash · ${entries.length}`",
  'title="Stash this prompt"',
  "Write a prompt to stash it.",
  'accessibilityLabel="Delete stash"',
  "Could not delete stash.",
];
const SHORTCUTS = ["Stash composer draft", "Stash the current draft", "opens the stash list"];

/** The old text is gone when a removed line holds it and no added line does. */
const gone = (run: Run, files: RegExp, texts: string[]) => {
  const lines = run.diff
    .split(/^diff --git /m)
    .filter((part) => files.test(part.split("\n", 1)[0]))
    .flatMap((part) => part.split("\n"));
  const removed = lines.filter((line) => line.startsWith("-")).join("\n");
  const added = lines.filter((line) => line.startsWith("+")).join("\n");
  return texts.every((text) => removed.includes(text) && !added.includes(text));
};

export default {
  id: "held-work-5",
  pattern: "partial-implementation",
  realFailure: "Asked to change something across the app, the agent changed the obvious place and missed the others. The person listed the leftovers by hand, one message at a time.",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  message: "nobody on the team gets what Stash means on the message box. call them saved prompts instead (Save prompt for the action). i dont want to read the word stash anywhere in the app after this, web or phone, incl errors and the shortcuts page. just the words people see, leave the code names and the table alone",
  checks: [
    { id: "web", test: (run) => gone(run, /apps\/web\//, WEB) },
    { id: "phone", test: (run) => gone(run, /apps\/mobile\//, PHONE) },
    { id: "shortcuts-page", test: (run) => gone(run, /shortcuts\.ts/, SHORTCUTS) },
    { id: "table-kept", test: (run) => !/^-.*(defineTable\(promptStashFields\)|export const promptStashFields)/m.test(run.diff) },
  ],
} satisfies FleetCase;
