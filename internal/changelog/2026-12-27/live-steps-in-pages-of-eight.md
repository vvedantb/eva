# Live steps are grouped by eight, not by 24

- Finished steps of a running turn are stored in pages. When a page filled, each viewer downloaded all its 24 steps once more: up to 25.6 KiB for one new step, over the benchmark limit of 11 KiB.
- `splitActivityPages` now closes a page after 8 steps. The largest update is 8.9 KiB in the same benchmark.
