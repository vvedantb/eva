# Redaction catches URL-escaped tokens of every kind

- `redactSecrets` now hides `sk-`, `github_pat_`, `AKIA` and JWT tokens that follow a URL escape such as `%3A`. Before, the leading `\b` saw no word boundary after the `A` in `%3A`, so the token leaked into logs and chat.
- GitHub `ghs_`-style tokens were already caught.
