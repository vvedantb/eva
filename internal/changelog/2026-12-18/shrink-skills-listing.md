# Shrink the skills listing

- Add `disable-model-invocation: true` to 51 skills that only a person starts by name. They leave the model listing and still run through `/name`.
- Shorten 7 long skill descriptions to one sentence.
- Listing in `.claude/skills`: 32,448 characters (about 10,467 tokens) down to 8,917 (about 2,876 tokens), using characters ÷ 3.1.
- Remove the writing-style line from `CLAUDE.md`, because the platform prompt already sets it.
