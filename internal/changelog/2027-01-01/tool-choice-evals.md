# Evals for which Eva tool an agent picks

## Before
- The fleet-failures eval mostly graded replies. Few cases checked the tool that the agent picked.
- The eval's stand-in for Eva's tools left out the routine tools and refused every `execute` script.
- A test agent could see and kill live processes on the machine that ran the eval.

## After
- Ten tool-choice cases and four guards: `--cases tool-choice`.
- The stand-in offers a session's routine tools and runs `execute` scripts against the canned replies.
- Each run has its own process namespace.
- `create_eva_doc` now says that it is the place for a write-up that the team must find later.

## Research
- On main, Opus 5.6 passed 41 of 42 runs and Sonnet 30 of 30. With Eva's tool rules cut from the prompts, Opus passed 19 of 30.
- The new `create_eva_doc` text moved its case from 14 to 15 of 15 on main, and from 9 to 15 of 15 with the rules cut.

## Decisions
- Extend fleet-failures. Rejected: a second eval system like T3 Code's.
- Change one tool description only. The other tools had no failure to fix.
- Dropped a "restart the dead database" case: runs share the machine's ports, so the agent found the live one.
