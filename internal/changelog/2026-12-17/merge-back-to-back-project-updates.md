# Back-to-back project updates make one entry; the raw prompt is hidden

- Consecutive automatic coordinator turns with no person message between them now show as one "Project update · View" line on web and phone. `systemLines` merges them into one `projectUpdate` line holding `updates` (each a wake and its quiet reply).
- The View modal lists each update in time order through the shared `projectUpdateEntries`: the wake's event lines (`wakeMessageLines`), then Eva's reply. The coordinator instructions no longer show. A wake without a loaded reply now also shows its event lines, not the raw prompt.
- Per-task threads (`findUpdateFolds`) are unchanged.
