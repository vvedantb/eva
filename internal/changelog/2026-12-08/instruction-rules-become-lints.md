# Instruction rules become lints

- New `eva/no-manual-memo` oxlint rule (`scripts/oxlint/eva-plugin.mjs`) fails on `useMemo` and `useCallback` in web, mobile and shared code. React Compiler already memoises these files. A file that opts out with `"use no memo"` may still memoise by hand.
- Removed the last manual memos in seven web files. `compiler-check` still reports no bailouts, so the compiler covers each one. The per-repo query maps in two sidebars now share `perRepoQueries`.
- `useGatewayDictation` closes its session through the module-level `closeDictation`, so the unmount effect has no function dependency.
- `CLAUDE.md` drops rules that a lint, compiler check or CI script already enforces: banned types, manual memo, `useEffect`, component calls, reduced motion, source-text tests and the shared backend. The three lines on web/mobile sharing became one.
- `AGENTS.md` is now a symlink to `CLAUDE.md`. The two had drifted, with contradictory git rules, so Codex and Cursor now follow the same rules as Claude.
