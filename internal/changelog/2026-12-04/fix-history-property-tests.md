# Past bug fixes now have property tests

- 81 fast-check properties in `packages/backend/tests/properties/` cover 52 past fix commits in pure logic (redaction, URL guards, SSRF guard, branch names, usage limits, repo links, stream parsing and more).
- Each test name starts with the fix commit's short sha. Each property was checked to fail against the pre-fix code.
- Scope: about 700 fix commits that touched shared, backend or web lib code were triaged. Convex handlers, UI, config, prompts and removed code were skipped.
- `fast-check` is a new dev dependency of `@eva/backend`.
- Two live bugs were found and left out of the tests: `redactSecrets` misses non-GitHub tokens after `%3A`, and monorepo links break for app or owner names that match reserved route segments.
