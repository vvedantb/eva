# Preview comment token: security fixes

- `peopleByToken` returns teammate names only. Emails no longer reach the previewed page, whose own scripts can read the token.
- `threadByToken`, `replyByToken`, `setResolvedByToken` and the HTTP `resolve` op accept only a root preview comment in the token's chat, not any message in it.
- `generateUploadUrlByToken` and the HTTP `upload` and `send` ops check that the user can still open the chat, before any file is stored.
- The token's `aud` claim must be exactly the comments audience; an array of audiences is refused.
