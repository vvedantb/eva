# Reduce project, Needs You and preview query latency

- Share project task, permission and session reads. Skip failed-run subscriptions for rows that cannot display failures.
- Index quick tasks separately so project tasks no longer consume the 100-row quick-task window. Stop reading preview messages once the reply is known.
- Benchmark six queries in CI. Report individual calls over 250 ms and flag regressions over 500 ms even in small production samples.
- Large single-repository project lists share live sandbox and turn lookups. PR lists skip sessions without linked repositories. Needs You reads standalone session PRs directly.
