# UI detector matches whole words

## Before
- `isUiImplementationTask` matched keywords as substrings, so "ui" fired inside "builder" and "quick", and "form" inside "performance". About 9% of prod tasks got the UI steps only from such a match.
- Layer A (80 labelled briefs, 16 Dec 2026): precision 58.2%, recall 86.5%, specificity 46.5%.

## After
- One regex matches each keyword as a whole word, plus plain inflections (`tabs`, `styled`, `rendering`).
- Added UI nouns that real UI briefs used only inside other words: selector, redesign, renderer, styling, card, view, border, click, avatar, spinner, indicator, animation, timeline, composer.
- Removed "align" and "table": in this codebase they usually mean code alignment and Convex tables.
- Layer A (same 80 briefs, 17 Dec 2026): precision 85.0%, recall 91.9%, specificity 86.0%. Prod-weighted: precision 67.1% → 82.3%, recall 81.0% → 91.5%, specificity 65.7% → 83.0%.

## Decisions
- Whole-word matching alone would cut recall to about 59%: 10 of 37 UI briefs matched only through substrings. The new keywords win that recall back.
- The new keywords were picked by reading the missed briefs in this sample, so the scores flatter the change. A fresh labelled sample would confirm them.

## Follow-ups
- 16 labels are still awaiting the owner's spot-check; scores can move after that.
