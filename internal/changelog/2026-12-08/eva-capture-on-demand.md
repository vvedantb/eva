# Browser and capture rules load on demand

- The shared-browser and recording rules moved out of the chat system prompt (`CHAT_STATIC_INSTRUCTIONS`) into the `eva-capture` skill, which is now always installed. The prompt keeps a two-line pointer.
- Saves 3,239 characters on every Claude model call in a chat. Terminal-Bench measured Eva's system prompt at about 3,200 tokens per call before the change.
- `eva-capture` now holds every rule the prompt had, and its no-edit rule covers only the capture itself.
- The benchmark gained a `verify` layer (`eva-verify` arm) to test a "verify before finishing" instruction before it ships.
