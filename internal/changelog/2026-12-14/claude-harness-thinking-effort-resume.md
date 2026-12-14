# Claude harness: real thinking-off, explicit effort, visible context loss

## Before
- The Haiku "No thinking" toggle left out the SDK `thinking` field. Current models then think adaptively, so "off" still thought.
- Opus "High" was never sent: a `providerDefault: "high"` rule dropped it. The Opus 5.5 API default is medium, so High could run at medium.
- When a saved Claude conversation could not be restored, the turn started a blank session without saying so. The model still read "earlier instructions still apply".

## After
- Thinking off sends `thinking: { type: "disabled" }`, which the SDK passes to the CLI as `--thinking disabled`.
- Every Claude turn now sends the effort level the menu shows, including each model's default. Codex, Cursor and OpenCode keep the old rule: omit a default level.
- When context is lost, the model gets a short note before the prompt, and the turn log shows an "Earlier context lost" row. This covers the one-shot and warm-daemon paths.

## Research
- SDK 0.3.282 types support `adaptive`, `enabled` and `disabled`, but not `between_tools`.
- claude-api skill: Opus 5.5, Sonnet 5.5 and Fable 5.2 reject `disabled` with a 400. Haiku 5.5 accepts it at high effort or below.
- Default effort: Opus 5.5 medium, Haiku 5.5 medium, Sonnet 5.5 and Fable 5.2 high. Claude Code can apply its own default, so a missing level is not safe.
- Audit sources: quick tasks 1230 (harness) and 1231 (prompt handling).

## Decisions
- Always send Claude effort, and delete `providerDefault`. This keeps Eva's `default` as the only source of truth. Rejected: correcting `providerDefault`, because the Claude Code default can change between CLI versions.
- Limit "always send" to Claude. Cursor and Codex defaults were not checked, and Cursor tests rely on the omission.
- Keep `thinkingToggle` (Haiku only) as the guard that stops `disabled` from reaching Opus, Sonnet or Fable. Rejected: a second model check in the callback, because it would duplicate `aiModels.ts`.
- Remove the `alwaysThinkingEnabled` setting and the dead Claude "off" effort path. The SDK `thinking` option now does both jobs.
- Mark a lost context in `claudeSession.ts` and use it once, on the next real prompt. Then the boot path (transcript missing) and the CLI "No conversation found" path share one notice.

## Follow-ups
- Opus High now costs more than before, because it really runs at high. Measure cost per completed task.
- Not done: effort sweeps for Sonnet, Fable and opusplan, and new turn-cap or silence-kill values. Both need measured runs.
- Not done: a `report_broken_environment` MCP tool, system-prompt drift on a resumed session, and refusal handling. These are outside the harness files or owned by Claude Code.
- The first deploy changes the daemon opts signature for Claude chats, so each warm daemon restarts once.
