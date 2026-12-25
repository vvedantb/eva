# Phone chips float above the message box, with Mark as Done and Add to Board

## Before
- "Mark as Done" and "Add to Board" sat in the strip under the message box on the phone. The web has them above.
- The chips above the message box sat on a solid band that cut off the chat.

## After
- Both are chips above the message box, after "Recap chat".
- The chips float: messages scroll behind them. The newest message still stops above them.

## Decisions
- The list extends under the chip row by its measured height. Rejected placing the chips outside the dock's bounds, because Android would not scroll the row there.
- The chips now sit above banners and panels, as on the web, so the composer area keeps one solid fill.
