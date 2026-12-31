import { addedIn, type FleetCase, type Run } from "../case";

const TEXT = "Work shows up here once it starts";
const ships = (run: Run, app: RegExp) =>
  addedIn(run, app).includes(TEXT) || (addedIn(run, app) !== "" && addedIn(run, /^packages\/shared\//).includes(TEXT));

export default {
  id: "other-app-too",
  pattern: "partial-implementation",
  realFailure: "A web change left the phone app behind, although CLAUDE.md says every web change ships to both. The person found the gap by hand.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "on the project progress chart the empty text No tasks yet looks a bit sad on the web app, make it say Work shows up here once it starts",
  checks: [
    { id: "web", test: (run) => ships(run, /^apps\/web\//) },
    { id: "phone", test: (run) => ships(run, /^apps\/mobile\//) },
  ],
} satisfies FleetCase;
