# Benchmarks hold the live turn, context meter and tag picker savings

## Before

- The live turn, context meter and tag picker payloads were cut on 21 December 2026, but no benchmark limited their size. A change could send the whole turn again and CI would pass.
- The Android size limit still used an 18,732,524-byte release from before the bundle got smaller.

## After

- `pnpm bench:scale` also runs `loadtest/payload.bench.ts`. It fails when:
  - one new step in a 100-step turn sends more than 11 KiB or writes more than 12 KiB. The whole turn is over 100 KiB.
  - the context meter for 40 runs with 50 KiB logs sends more than 1 KiB.
  - the tag picker for 500 sessions sends more than 1 KiB.
- The Android baseline is 18,541,326 bytes, the size of release 0.1.449 and 0.1.450.

## Decisions

- The checks measure bytes, not time. Bytes are the same on every runner, so the limits can sit close to the real numbers.
