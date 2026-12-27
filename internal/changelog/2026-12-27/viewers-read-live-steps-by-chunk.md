# An open chat downloads each finished step once

- Finished steps of a running turn are stored in pages of 24. An open chat read the older steps by page. Each time a page filled, it downloaded all 24 steps a second time: up to 25.6 KiB for one new step, over the benchmark limit of 11 KiB.
- `live` in `streaming.ts` now names the small chunks inside the pages, as it did before the pages. The largest update is 3.9 KiB in the same benchmark.
- The pages stay for the agent's own writes, so a heartbeat still reads and writes little in a long turn. An open chat has one subscription per chunk again.
