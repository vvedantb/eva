# Claude harness: real thinking-off, explicit effort, visible context loss, structured doc output

## Before
- The Haiku "No thinking" toggle left out the SDK `thinking` field. Current models then think adaptively, so "off" still thought.
- Opus "High" was never sent: a `providerDefault: "high"` rule dropped it. The Opus 5.5 API default is medium, so High could run at medium.
- Launches without composer traits (automations, PR recap, doc agents) sent no effort at all, so Claude ran at whatever default it chose.
- When a saved Claude conversation could not be restored, the turn started a blank session without saying so. The model still read "earlier instructions still apply".
- Doc interview and generate agents forced JSON by prompt text, then dug the JSON out of free text.

## After
- Thinking off sends `thinking: { type: "disabled" }`, which the SDK passes to the CLI as `--thinking disabled`.
- Every Claude sandbox run gets an explicit effort: the chosen level, or the menu default when none was chosen. Other providers keep their native default.
- When context is lost, the model gets a short note before the prompt, and the turn log shows an "Earlier context lost" row. This covers the one-shot and warm-daemon paths.
- Doc agents pass a JSON Schema. The callback sets the Agent SDK `outputFormat`, and the result text comes from `structured_output`.

## Research
- SDK 0.3.282 types support `adaptive`, `enabled` and `disabled` thinking (not `between_tools`), and `outputFormat: { type: "json_schema" }`.
- claude-api skill: Opus 5.5, Sonnet 5.5 and Fable 5.2 reject `disabled` with a 400. Haiku 5.5 accepts it at high effort or below.
- Default effort: Opus 5.5 medium, Haiku 5.5 medium, Sonnet 5.5 and Fable 5.2 high. Claude Code can apply its own default, so a missing level is not safe.
- Audit sources: Eva docs 33 (prompt quality), 34 (harness) and 35 (prompt handling).

## Decisions
- Fill Claude's effort once, at the sandbox launch (`launchReasoningLevel` in `aiModels.ts`, used by `execution.ts`). Every launcher gets it, including paths that never call the composer payload.
- Deleted `providerDefault`. The composer payload omits only Eva's own default again, for every provider. Rejected: an always-send rule in the payload, because launchers without traits skip it.
- The daemon restart signature uses the same resolved level, so prewarm and turn launches stay in sync.
- Only models with the `thinkingToggle` trait (Haiku) can turn thinking off. That stops `disabled` from reaching Opus, Sonnet or Fable.
- Removed the `alwaysThinkingEnabled` setting and the dead Claude "off" effort path. The SDK `thinking` option does both jobs.
- The interview schema is one flat object with a `ready` flag, not a union, because a structured-output schema needs an object at the top. The saved reply keeps its old shape (`{ ready: true }` or `{ question, options }`), so the UI does not change.

## Follow-ups
- Opus High now costs more, because it really runs at high. Measure cost per completed task.
- Doc prompts still say "output only JSON". The prompt-text task owns that wording, and it can go now that a schema enforces the shape.
- Not done: effort sweeps, new turn-cap or silence-kill values, a `report_broken_environment` MCP tool, system-prompt drift on resume, and refusal handling.
- The first deploy changes the daemon restart signature for Claude chats, so each warm daemon restarts once.
