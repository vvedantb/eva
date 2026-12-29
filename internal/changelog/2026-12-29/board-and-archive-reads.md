# Smaller board totals and project archive reads

## Before
- Opening the project archive loaded live tasks too. Unfiltered column counts could read over 100 full sessions to show a single badge.

## After
- Project task lists select live or deleted sessions by status in the index. Chat permissions still apply to each repository.
- Shared board counts follow status, review, visibility, project and repository changes. Filtered boards use the live query.
- Inbox email rows use built-in automation titles from the definition and retain custom titles.

## Research
- One production archive selected one deleted task out of 152. The same selection read 1,204 database bytes with the index against 541,343 before.
- Eight board counts read 922 KB in a 1,000-call sample. Three inbox reads each used 1,004 bytes.

## Decisions
- Count private computer completions from live rows when they could affect the displayed total.
- Publish counts only for boards that fit in one backfill transaction. A missing count keeps the live query available.
