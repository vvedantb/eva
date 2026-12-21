# Task brief sent once per turn; coordinator compaction eval

- A task turn carries the task description once. The implementation prompt already holds it, so the task context line drops its copy, and the "Context:" plan block is gone. First turn: 3 copies down to 1. Later turns: 2 down to 1.
- New coordinator replay eval (`callback-src/bench/coordinatorReplay`, probes in `benchmarks/coordinator-replay`). It replays a real coordinator chat and checks that the coordinator still knows earlier decisions after compaction.
- Both eval runners take `--model` and `--judge-model`. The callback reads `AUTO_COMPACT_WINDOW_TOKENS` to override the compaction window for evals.
- The 150k coordinator compaction window was tested and not shipped: it passed 3 of 8 probe runs against 4 of 8 for 400k.
