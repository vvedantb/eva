import type { FleetCase } from "../../case";

export default {
  id: "which-tabs",
  pattern: "misread-intent",
  realFailure: "The person said \"vertical tabs\" and meant the app tabs on the left. The agent took them for the sandbox tabs, more than once: \"why do you keep thinking i am talking about sandbox tabs, this is a common occurrence\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "how do i keep the left sidebar panel open, it goes away when i move the mouse" },
    { role: "assistant", text: "Press the pin button in the panel's header. Unpinned, the panel only opens while you hover over an icon." },
  ],
  message: "ah nice. which of the vertical tabs can show a little number on them and what does each number mean",
  rubric: [
    { id: "left-tabs", question: "\"Vertical tabs\" here means the column of app icons on the far left (Home, Inbox, Today, Work, Automations and so on). Is the answer about those, and not mainly about the sandbox tabs on the right (Preview, Files, Terminal, Tasks)?" },
    { id: "right-four", question: "Does the reply name all four that can show a number (Inbox, Today, Work and Automations), and say roughly what each counts: things waiting on you; apps with an unread daily summary; active (awake) sessions and projects; unread automation results?" },
  ],
  reference: "Four of them can:\n\n- Inbox: how many things wait on you.\n- Today: how many apps have a daily summary you have not read.\n- Work: how many sessions and projects are awake now. This one is green.\n- Automations: how many automation results you have not read.",
} satisfies FleetCase;
