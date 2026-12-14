# Claude agents no longer get the plan-mode tools

- `buildSdkOptionsFromParts` (`callback-src/providers/claudeSdk.ts`) sets `disallowedTools: ["EnterPlanMode", "ExitPlanMode"]`. Eva chats stopped using SDK plan mode, and nothing writes `proposedPlans` any more, so an agent can no longer enter a mode Eva does not support.
- Measured through the Agent SDK: the two tools cost 18 tokens per call (deferred names only). `AskUserQuestion` costs 1,389 tokens per call and stays, because blocking questions need it.
