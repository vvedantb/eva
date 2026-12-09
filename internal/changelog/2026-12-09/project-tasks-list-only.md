# Project Tasks panel: list only

- The project Tasks tab on web and phone shows the list only. The List / Board switch and the board layout are gone, as the tab is a side panel and not a full page.
- Removed `?taskView=` (`projectTaskViewParser`), the phone's persisted layout store, and `PROJECT_TASK_LAYOUTS`, `PROJECT_TASK_LAYOUT_LABELS` and `ProjectTaskLayout` from `@eva/shared/projectView`.
- The Sessions board and the Projects board are unchanged.
