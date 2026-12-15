---
model: haiku
---

Review all changes made in this conversation and add one new entry file: `internal/changelog/<YYYY-MM-DD>/<slug>.md`, in today's date folder (create the folder if it does not exist). The slug is the entry's title in short kebab case. One file per entry, so two PRs never conflict. Never edit the month files (`internal/changelog/<YYYY-MM>.md`); they are history.

The entry is the record a future reader uses to learn what changed and why, so keep the reasoning, not only the feature.

Format:

```md
# <Title>

## Before
- How it worked, and the problem or symptom that started the work.

## After
- What changed, for users and in the system.

## Research
- What was checked or measured, and what it showed (with the number when there is one).

## Decisions
- Each choice made, with its reason. Name alternatives that were rejected and why.

## Follow-ups
- Open risks, work left, or manual steps outside the code.
```

Rules:

- Only add entries for medium-to-large changes/features, not quick fixes or bug fixes
- Leave out a section that has nothing to say; never write filler
- One idea per bullet, about 25 words or fewer; describe behaviour and reasons, not line-by-line implementation
- Name files, functions or tools only when a reader needs them to find the change
- If multiple features were implemented, group them in one file if related, or create separate files if unrelated
