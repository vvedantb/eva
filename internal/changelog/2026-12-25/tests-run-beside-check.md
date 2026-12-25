# Tests run beside Check

## Before
- One job ran lint, typecheck, dead code, guards and all tests on 4 vCPUs.

## After
- Tests have their own job, `tests / Check`. The release waits for both jobs before it publishes.

## Research
- Reordering the commands, or running three at once, gained nothing: the processor is already full.
- An 8-core Boat runner waited 64 s for a machine and then took 64 s, so it was slower than the free runner and costs money.

## Follow-ups
- If `check / Check` is a required status check, add `tests / Check` too.
