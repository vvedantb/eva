# Manual memo comes from @vvedantb/config

## Before

- `@vvedantb/config` was `^0.24.0`.
- `scripts/oxlint/eva-plugin.mjs` defined `eva/no-manual-memo` for web, mobile and shared source.
- That local rule banned `useMemo` and `useCallback`, and skipped a file that says `"use no memo"`.
- `ChatMessage` was also wrapped in `memo`.

## After

- `@vvedantb/config` is `^0.25.2`.
- `.oxlintrc.json` turns on `vvedantb/no-manual-memo` for the same paths.
- The local plugin is gone.
- `ChatMessage` is a plain function. The React Compiler already memoises that file.
- `ResizablePanelLayout` keeps `useCallback`. It opts out of the compiler, and the shared rule has no opt-out, so that import has a scoped disable.

## Research

- npm published `0.25.2` after `vvedantb/v#213`.
- The published plugin adds `no-manual-memo`. Existing rule files are unchanged.
- `oxlint/base.json` now sets `import/no-duplicates` to error. Eva already sets that rule itself and does not extend the base.
- The shared base also differs on `react/exhaustive-deps`, `no-console`, `no-unused-vars` and `typescript/consistent-type-imports`. Extending it would change those severities.

## Decisions

- Eva keeps its own `.oxlintrc.json` rules. Only the memo ban moves to the shared plugin.
- `ResizablePanelLayout` stays opted out. Removing `useCallback` there would change the toggle while the compiler is off.

## Follow-ups

- None.
