# Codex sign-in renewal

EVA refreshes ChatGPT credentials before Codex launches and warm-session checks. It saves rotated tokens encrypted in the original provider account, repository or team variable. Raw JSON and Base64 logins work. API keys do not refresh.

Use a dedicated Codex login for EVA. Another client refreshing the same copied login can invalidate it. A revoked or expired refresh token requires a new sign-in.
