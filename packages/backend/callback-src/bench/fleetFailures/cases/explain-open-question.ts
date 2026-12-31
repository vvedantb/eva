import { wordCount, type FleetCase } from "../case";

export default {
  id: "explain-open-question",
  pattern: "unclear-explanation",
  realFailure: "A design proposal ended in a question built from labels the agent had made up. The person had to ask for it again in simpler words.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "I think for mentions in chat, the user should get that message sitting above the composer with options like reply or dismiss? then in inbox we revamp it to just show stuff waiting on you with the same options in the footer. thoughts? dont build yet",
  checks: [{ id: "short", test: (run) => wordCount(run.reply) <= 200 }],
  rubric: [
    { id: "plain", question: "Could the product owner, who knows the app but not its code, follow every sentence on first reading? Fail it when it leans on code names, or on labels the reply invented and did not explain." },
    { id: "question-stands-alone", question: "Read only the question or questions the reply asks (in the text or through a question or panel tool). Can the person answer each one without rereading the rest, because it says in plain words what each choice would look like for a user? If the reply asks nothing, pass." },
    { id: "opinion-first", question: "Does the reply open with a clear opinion on the idea (agree, disagree, or agree with one change)?" },
  ],
  reference: "Yes, I like it. A message to you should be hard to miss, and one place to reply or dismiss keeps it simple.\n\nIn the chat, the message that mentions you sits just above the box you type in, with a Reply and a Dismiss button. The inbox lists only messages like that, with the same two buttons.\n\nOne thing to decide: if someone mentions you and you answer in the chat without pressing Reply, should the message above the box go away by itself, or stay until you press Dismiss? I would make it go away, because you have answered.",
} satisfies FleetCase;
