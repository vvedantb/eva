# Phone catches up with four web changes from 18–19 Dec

## Chat: provider icon after Eva's name
- Before: the phone showed the turn's model only in the swipe-to-reveal details under a message.
- After: Eva's name line reads "Eva · 14:02 · [provider icon]" in the main chat, as the web (#2162, #2163). The icon's title holds the model, reasoning level and account (`TeammateName` takes `model`; `ModelIcon` from `MessageDetails`).

## Preview comments
- Resolve and Reopen now also sit in the thread header, beside the previous and next steps, as the web (#2138). The list card keeps its Resolve too, as on the web. `ResolveButton` is one component for both.
- Back from a thread returns the list to the scroll position it had, as the web (#2137). The sheet's screen state carries the offset (`SheetScreen`).
- Eva's answer already showed as a normal reply in the phone thread (#2149); no change.

## Documents: Show chat documents
- The Documents tab has an options button with "Show chat documents", on by default, as the web Documents rail (#2209). It is stored on the device.

## Stats charts
- Impact shows "Runs over time": completed runs per bucket, stacked by type (the four largest types, then Other), with a legend (#2199).
- Usage shows "Cache hit rate" per hour or day, 0–100%, except for All time (#2187).
- Both draw with `react-native-svg` (`StatsLineChart`). The series maths (`runTypeSeries`, `buildCacheHitSeries`, `bucketStartsBetween`, `formatBucketLabel`) and the web chart colours move into `@eva/shared/statsCharts`; the web imports them from there.
- "Other" uses the muted text colour on the phone; the web's accent colour is nearly the card colour on the phone.
