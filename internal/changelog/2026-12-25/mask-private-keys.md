# Private keys are masked, and Claude no longer sees masked secrets

## Before
- `redactSecrets` knew GitHub tokens, API keys and JWTs, but not private keys. A multi-line key in a command's output showed in full in the chat.
- Masking covered only the copy shown in the chat. The model read the raw output.

## After
- `redactSecrets` masks PEM private keys and the private part of a JWK. It also catches a key that lost its BEGIN line, and an RSA key that lost both markers.
- `maskToolSecrets`, a `PostToolUse` hook on Bash in Claude chats, masks a command's output before the model reads it.
- `CLAUDE.md` says how to list env names without printing values.

## Limits
- The hook runs only for commands that succeed. The SDK cannot rewrite the output of a failed command; the chat copy is still masked.
- Bash only. Masking a file read would put `***` into the text the agent edits, and preview links need their tokens.
- Codex, Cursor and OpenCode chats still give the model the raw output.
- A secret in an unknown format still gets through.
