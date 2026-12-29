# Smaller reads for lists and badges

## Before
- Opening the tag picker read up to 1,256 documents and 2.45 MB in a production sample on December 29.
- Project status, document lists and the automation badge loaded task descriptions, document bodies and full run results.

## After
- Tag suggestions use counts maintained as work changes, including moves between apps and projects.
- Project lists read compact in-progress rows and reuse the completed count. Live session lists skip teammates’ personal work in the index.
- Document lists read saved previews and resolve each source chat once. Automation badges follow the newest run even when an older run finishes later.

## Research
- Tag queries used 2.73 MB of 6.79 MB in 1,001 calls. A later sample showed 2.03 MB across 14 automation badge reads.

## Decisions
- The extra writes are limited to relevant changes. The original rows stay readable during backfill and for boards too large to summarize safely.
- App lists reuse existing repo permissions. Sandbox callers and repos missing from the permission list still go through a live check.
