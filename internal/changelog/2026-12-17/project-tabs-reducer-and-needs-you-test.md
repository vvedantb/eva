# Project tabs: one pure transition function, guarded by tests

- `projectTaskTabsTransition` in `projectSandboxTabs.ts` owns open, open from the Tasks list, select and close. `useProjectTaskTabs` only stores the tabs and navigates.
- `projectPanelTabs` owns the panel's shown tab and its leading rail tabs (Tasks first). `ProjectSandboxPanel` only maps them to descriptors.
- A transition table in `projectSandboxTabs.test.ts` names the fix each row guards: #1813, #1814 and #1991.
- A property test in `projectStatus.property.test.ts` checks that the Tasks tab's Needs you count equals the Needs you rows with a reason (#1771, #1809).
- Open gap: the project card counts `needsYou.length`, which includes archived tasks (for example a merged task whose last run was stopped). The Tasks tab does not. Not fixed here, because the fix changes what users see.
- No visible change. Web only: the phone app has no project task tabs.
