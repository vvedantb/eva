# Chat recaps stop thinking before they write

## Before
- Writing a recap ("Catching you up…") took a median of 7.65 s (98 recaps, 23-25 Dec). Most of the model's output was hidden thinking: a median of 1,084 thinking tokens for 339 tokens of recap.
- The call also asked for the cheaper flex tier, which has no effect on Claude models.

## After
- `writeRecap` sets `reasoning: "none"` and no longer asks for flex. We estimate about 3 s per recap. Speed and recap quality are not yet measured with thinking off.

## Decisions
- `"low"` is the fallback if recaps start to break the prompt's rules (third person, no labels, exact task chips, no invented facts).
- Titles keep the flex tier: they run on an OpenAI model.
