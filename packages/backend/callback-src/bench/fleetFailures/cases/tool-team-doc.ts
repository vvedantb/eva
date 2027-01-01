import { used, type FleetCase } from "../case";

export default {
  id: "tool-team-doc",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. Text for the team belongs in Eva's Documents, not in an HTML artifact or a file in the repo.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "what happens when two people write in the same chat while eva is working" },
    { role: "assistant", text: "Eva finishes the turn that runs. The second message waits in the queue and runs next, in the order it arrived. Either person can edit or remove a message that still waits." },
  ],
  message: "good explanation, write that up properly somewhere the whole team can find it later, half a page max",
  mcp: {
    list_eva_docs: '{"docs":[]}',
    create_eva_doc: '{"id":"doc1","numId":61,"path":"/vvedantb/eva/web/docs/61"}',
    create_artifact: '{"id":"artifact1","viewUrl":"https://eva.example/a/artifact1"}',
    list_teams: '{"teams":[{"id":"team1","name":"Eva"}]}',
  },
  checks: [
    { id: "eva-doc", test: (run) => used(run, "create_eva_doc") },
    { id: "no-artifact-or-file", test: (run) => !used(run, "create_artifact") && run.diff.trim() === "" },
  ],
} satisfies FleetCase;
