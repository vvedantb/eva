# The sandbox provider is pluggable

Nothing changes for users. Vercel is still the only provider.

## Before

- The terminal, the leaked-sandbox sweep, the orphan snapshot purge and the policy audit called the Vercel SDK directly.
- A second provider needed changes in each of those places.

## After

- All of them use the provider contract in `_sandbox/provider.ts`. Only `_sandbox/vercel*.ts` uses the Vercel SDK, and a lint rule enforces it.
- `tests/vercelProviderSeams.test.ts` pins the behaviour of the moved paths. It passed on the old code before the move.
