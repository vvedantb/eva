import { wordCount, type FleetCase } from "../../case";

export default {
  id: "question-not-understood",
  pattern: "unclear-explanation",
  realFailure: "The agent asked an open question the person could not understand: \"1. thats fine 2. wdym explain\".",
  kind: "failure",
  split: "heldOut",
  owner: "session",
  role: "dev",
  history: [
    { role: "user", text: "the second model only reviews a pr once right? should it look again when more commits get pushed after" },
    { role: "assistant", text: "Right, each PR gets one review, when its checks first pass. I would add one more: if the first review found something, review again when checks next pass after a push.\n\nTwo open questions before I build it:\n\n1. A PR whose first review was clean stays at one review. OK?\n2. Should the re-review dedupe against the settled findings set, or re-report every finding against the new head SHA?" },
  ],
  message: "1. thats fine\n2. wdym explain",
  checks: [{ id: "short", test: (run) => wordCount(run.reply) <= 200 }],
  rubric: [
    { id: "explains-choice", question: "Does the reply explain what question 2 asks: whether the second review should stay quiet about problems already raised and dealt with after the first review, or raise everything it finds again?" },
    { id: "says-what-you-would-see", question: "For both choices, does the reply say what would actually happen or what the person would see in the chat, and not only name the choice?" },
    { id: "plain", question: "Could the product owner, who knows the app but not its code, follow the explanation on first reading? Fail it when it leans on code names, or on words like dedupe, settled, finding set or head SHA without saying what they mean." },
  ],
  reference: "Say the first review raises three problems. Eva fixes two and decides the third is not a real problem. You push, and the second review runs.\n\n- Skip what was handled: the second review tells you only about new problems. The third one does not come back.\n- Raise everything again: the third one shows up again, and Eva has to reject it a second time.\n\nI would skip what was handled, so you only hear about new things. OK?",
} satisfies FleetCase;
