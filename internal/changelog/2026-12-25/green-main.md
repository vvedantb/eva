# Unblock CI on main

## Before
- `pnpm lint` failed on a manual `useCallback` in the phone's Merge PR chip.
- The APK budget test held its own copy of the baseline, so raising the baseline in #2343 broke it.

## After
- The React Compiler memoises the callback.
- The test reads the baseline from `scripts/bench-apk.py`. The budget itself is unchanged.
