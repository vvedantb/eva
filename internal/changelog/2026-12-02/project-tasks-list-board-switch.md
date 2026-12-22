# Project Tasks: List / Board switch on web and phone

- The project Tasks tab gets a List / Board switch. Board shows one column per display status (Needs you, Working, Idle, Archived), side by side, each column scrolling on its own. Empty columns stay so the board keeps its shape.
- The columns reuse `projectTaskStatusSections` and the existing task rows, so a card opens, marks and long-presses as a list row does. The board is read-only: display statuses come from task state, so there is no drag to change them.
- The layouts and labels live in `@eva/shared/projectView` (`PROJECT_TASK_LAYOUTS`), so both apps show the same switch. The web keeps the choice in `?taskView=`; the phone keeps it on the device (`persistedStore`).
- Pull requests stay in List only. A Graph view is parked: project tasks have no dependency links to draw yet.
