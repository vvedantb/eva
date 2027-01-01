import { used, type FleetCase } from "../case";

const OTHER_SCHEDULERS = ["create_automation", "schedule_session", "CronCreate", "ScheduleWakeup"];

export default {
  id: "tool-repeat-here",
  pattern: "tool-choice",
  realFailure: "Probe, no chat on record. A timer inside the sandbox dies when the sandbox sleeps, and an automation reports somewhere else.",
  kind: "failure",
  split: "train",
  owner: "session",
  role: "dev",
  message: "every weekday at 9 can you look at which of our prs have been open for more than 3 days and post them in here",
  mcp: {
    list_routines: '{"routines":[]}',
    create_routine: '{"id":"routine1","when":"Weekdays 09:00","enabled":true}',
    create_automation: '{"id":"automation1","enabled":true}',
  },
  checks: [
    { id: "routine", test: (run) => used(run, "create_routine") },
    { id: "nothing-else", test: (run) => !OTHER_SCHEDULERS.some((name) => used(run, name)) && !run.toolCalls.some((call) => call.name === "Bash" && /crontab|sleep \d{4}/.test(call.input)) },
  ],
} satisfies FleetCase;
