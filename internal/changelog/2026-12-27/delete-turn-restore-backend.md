# Delete the unused turn restore code

## Before

The server still had the restore-to-turn action, its session lock and the commit compare action, with no app calling them.

## After

They are deleted, with their tests. The `restoringUntil` session field is gone; no production session held it.
