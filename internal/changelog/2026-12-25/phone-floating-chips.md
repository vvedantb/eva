# Phone chips float above the message box, with Mark as Done and Add to Board

## Before
- "Mark as Done" and "Add to Board" sat in the strip under the message box on the phone. The web has them above.
- The chips above the message box sat on a solid band that cut off the chat.

## After
- Both are chips above the message box, after "Recap chat".
- The chips float: messages scroll behind them. The newest message still stops above them.

## Decisions
- The chip row is an overlay outside the dock (`FloatingChips`), so touches beside the chips reach the messages. Rejected a row inside the dock: its keyboard wrapper takes every touch.
- The chips now sit above banners and panels, as on the web, so the composer area keeps one solid fill.
