export const THERMO_NUCLEAR_CODE_REVIEW_PROMPT = `Audit the structure of the code changed by commits made in the past week, then fix the problems you find without changing behavior.

## Goal

Find the change that makes the code dramatically simpler, not the one that polishes it. Look for a reframing that uses the existing architecture better, so that whole branches, helpers, modes or layers disappear. Prefer deleting complexity to moving it: a refactor that leaves the reader with the same number of concepts is not an improvement. Prefer direct, boring code to clever code. Restructure nearby code when that is the clear path.

## What to look for, most important first

1. Structural regressions: a cohesive module that became more coupled, more stateful or harder to scan.
2. Missed simplifications: complexity that a different model of the state would remove.
3. Branching growth: special cases, one-off booleans, nullable modes or "temporary" branches added to an unrelated or already busy flow. Move the logic behind its own abstraction, a typed model or an explicit dispatcher.
4. Boundary and type problems: feature logic in shared paths, implementation details leaking through an API, logic in the wrong layer or package, and unnecessary optionality, \`unknown\`, \`any\` or casts. Where a silent fallback hides an unclear invariant, make the boundary explicit.
5. File size: a file that the commits pushed past 1000 lines. Split it unless there is a compelling structural reason and the file is still clearly organized.
6. Weak abstractions: thin wrappers, pass-through helpers, generic mechanisms that hide a simple data shape, copy-pasted logic, and new helpers that duplicate a canonical one.
7. Orchestration: independent work run in sequence where parallel is also simpler, and related updates that can leave state half-applied. Skip micro-optimizations.

## What to change

Fix the few structural problems that matter most, and leave cosmetic nits alone. Keep behavior the same. If a problem is real but too large or risky for one run, leave the code and name it in your summary. If nothing is worth changing, make no commit and say so in your summary.`;
