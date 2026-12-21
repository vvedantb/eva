# Faster CI, two heavy queries removed, smaller Android bundle

## Before
- A pull request waited 136 s for one benchmark job. The checks beside it took 70–80 s.
- The context meter downloaded every run's raw result event: up to 5.7 MB for one project, p50 718 ms.
- `sessions.listWork` returned every quick task in a repo (2.5 MB, p50 571 ms) to screens that needed only the tags.
- Android releases failed on main since 19 December, because the APK was about 6 KB over its size limit.

## After
- The benchmarks run as three jobs (`startup`, `interactions`, `backend`), each with its own baseline.
- `logs.contextUsage` returns one small total. It reads one raw event and sums the cost column of the rest.
- `sessions.listTags` returns the sorted tags. `sessions.listWork` and `sessions.listBoardNav` are deleted.
- The Android bundle leaves out `react-dom` and the zod translations, which only web code uses.

## Research
- The two browser suites take 27 s and 29 s locally, and together they report the same 72 metrics as before.
- Android JavaScript: 7,734,085 to 7,230,800 bytes. Compressed Hermes bytecode: 4,910,445 to 4,663,076 bytes.
- The web first load is 442 KiB gzip. React, Clerk, Convex and the router fill most of it, so no cut was worth making.
- `inbox:list` averages 2.4 MB read. Fewer messages for the new count changes nothing for the busiest user, so that idea was dropped.

## Decisions
- One runner per suite, not parallel suites on one runner: shared load skews the timings.
- The benchmark jobs restore the pnpm store that the check job saves. Their own cache was a second copy, uploaded again after a lockfile change.
- No tag index: it would add a write to every session change to save one read on three screens.

## Follow-ups
- The signed APK size is not measured. Lower the baseline in `scripts/bench-apk.py` after the next release.
- `turns:heartbeat` reads the whole streaming row on each beat (5.5 GB in three days). A separate row for the text would fix it.
- Local sandbox databases carry about 848 MB of old workflow rows, because each snapshot seeds over the last one.
