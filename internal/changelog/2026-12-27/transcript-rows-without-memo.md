# Chat rows are compared, not memoised

- The chat hooks on web and phone joined two queries with `useMemo`, and set state during render when the array was new. The lint rule forbids `useMemo`, so the checks on `main` failed and no phone version could go out.
- `newTranscriptRows` in `chatTranscript.ts` now joins the rows and compares them with the shown ones. The hooks no longer depend on memoising to stop.
- `openQuestion` reads the rows in order and stops at the first open question, instead of a `.filter()` on the query.
