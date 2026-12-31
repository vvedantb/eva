# Smaller chat history reads

## Before
- The jump rail fetched all user messages, including prompts already on screen.

## After
- Chats with no older history skip the query. The jump rail and up-arrow recall read earlier prompts up to the start of the live transcript.

## Research
- A production call read 559,981 bytes across 532 documents. Long conversations still need older prompts when first opened.
- Across ten recent chats with ten transcript rows loaded, three skipped the lookup. Prompt reads fell from 749,363 to 733,744 bytes on first open.

## Decisions
- Use the live transcript boundary so loading earlier pages does not move the query. Exclude the boundary itself to keep every prompt once.
