# Terminal-Bench harness for Eva's Claude layers

- `benchmarks/terminal-bench` runs Terminal-Bench 2.0 through Harbor and compares vanilla Claude Code with Eva and with Eva minus one layer at a time (system prompt, message wrapper, eva MCP, system skills), plus Eva's SDK options alone.
- The bench runner (`callback-src/bench/runner.ts`) calls the production `buildSdkOptions`, `chatSystemPrompt`, `buildEditPrompt` and system-skill writer, so the benchmark tracks production with no copied prompts or options.
- An offline stdio MCP stub serves the real eva tool list (92 tools, built from `buildVisibleTools` and `codeModeTools`), and every call returns "not available in benchmark", so no run writes to a real chat.
- Every arm uses the same Claude Code CLI pin (`CLAUDE_CODE_VERSION`), model and effort. The build writes the pins to `dist/pins.json`.
- `buildVisibleTools` in `convex/mcp/tools.ts` now owns the Ask-teammates filter. The hosted `/mcp` and the bench stub share it.
- The bench sources have their own tsconfig (ES2023 + DOM, because they import Convex modules), and `typecheck` now checks it.
