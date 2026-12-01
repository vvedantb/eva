# Phone: "All apps" on Projects, Quick Tasks and Today, as the web

- The web joined Projects, Quick Tasks and Today across apps behind one saved app filter (#1683, #1688, #1690); the phone stayed on one repo. The phone now has the same filter (`useAppFilter`, `AppPicker`, `AppSection` in apps/mobile/src/ui/AppFilter.tsx): "All apps" (the default) or one app, saved on the device as the web saves it in local storage.
- Shared, so the apps never drift: `resolveAppFilter`, `ALL_APPS` and `usePerAppRows` (`@eva/shared/appFilter`, moved from the web `usePerAppQueries`), and `useStandupStatuses` (`@eva/shared/standupTimeline`, moved from the web `useAppStandups`).
- On "All apps" with more than one app, project and task cards name their app above the title (the web `AppTag`) and standups name it in their heading. Select and its bulk bar wait for one app, as the web bulk actions. A task's Project submenu lists only its own app's projects.
- `useProjectActions` and `useQuickTaskActions` take the shown apps and find each item's own app for its link and its Move targets.
- Today's pill in the Inbox, and marking standups read, follow the shown apps.
