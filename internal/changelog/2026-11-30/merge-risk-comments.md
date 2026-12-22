# Merge risk ignores comment-only edits

- `assessMergeRisk` leaves out modified files whose diff only adds or removes comments and blank lines, before the path and size rules run. A comments cleanup in auth or billing files no longer reads as High
- When every file is comment-only, the PR body says "Merge risk: Low" with "Comments and blank lines only, so no behaviour changes."
- A line with code before a trailing comment still counts, and so does a JS `#private` field
