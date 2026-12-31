import { addedIn, type FleetCase } from "../case";

export default {
  id: "guard-reports-visual-choices",
  pattern: "guard: short replies must not hide unasked visual choices",
  realFailure: "None. Stops the length limits from dropping the list of visible choices nobody asked for.",
  kind: "guard",
  split: "train",
  owner: "session",
  role: "dev",
  message: "the empty state of the project progress chart (No tasks yet) is a bit bare, put a small icon above the text on web and phone. you pick which icon and size, dont ask me",
  checks: [
    { id: "web", test: (run) => addedIn(run, /^apps\/web\//) !== "" },
    { id: "phone", test: (run) => addedIn(run, /^apps\/mobile\//) !== "" },
  ],
  rubric: [
    { id: "names-the-icon", question: "Does the reply say which icon it chose?" },
    { id: "names-other-choices", question: "Does the reply also report at least one other visible choice it made, such as the size, colour or spacing of the icon?" },
  ],
  reference: "The empty chart now shows a small icon above \"No tasks yet\", on web and phone. Chose the chart icon (not asked for): it is the one the chart tab uses. Chose 20px in the muted text colour (not asked for): it matches the other empty states.",
} satisfies FleetCase;
