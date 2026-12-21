Stats Usage tab: a "Cache hit rate" line chart above "Spend over time".

- Each day or hour shows cache-read tokens as a share of all input tokens (uncached, cache reads, cache writes), across all models. Days with no runs leave a gap.
- `usage.summary` buckets now carry `cacheReadTokens` and `cacheCreationTokens`. `cacheHitPercent` is in `@eva/shared/usageFormat`.
- Fixed web charts drawing black: `cssColor` wrapped the full-colour theme tokens in `rgb()` a second time. It now resolves any CSS colour to `rgba()`.
