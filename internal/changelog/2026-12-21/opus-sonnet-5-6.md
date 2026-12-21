# Opus 5.6 and Sonnet 5.6

## Before

- "Opus" and "Sonnet" are Claude Code aliases. If the npm lookup failed, a sandbox used Claude Code 2.1.282, which runs older models.
- Opus 5.6 and Sonnet 5.6 had no price row. Each used the price of version 5, so cache savings were wrong.
- Sonnet 5.5 cache reads were priced at $0.20 per million tokens. The correct price is $0.10.

## After

- The minimum Claude Code version is 2.1.354, the first where "Opus" and "Sonnet" run 5.6.
- Opus 5.6 and Sonnet 5.6 have their own prices, from Anthropic's pricing page on 2026-12-21.
- A model with no price row now has no price. It no longer uses the price of an older version.
- The benchmarks expect and judge with the 5.6 models.
