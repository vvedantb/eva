# Project tabs: the × closes task tabs again

- Root cause: the UI kit's `.t-tab` rule sets `position: relative; z-index: 1`, so each task tab's trigger painted over its own absolute `×` button. A click hit the trigger and only selected the tab.
- The `×` now sits at `z-2` in `ProjectChatTabs`, above its trigger.
- `closeProjectTaskTab` picks the next tab: the left neighbour, else the right one, else Eva. Before, closing the first task tab went to Eva even when other task tabs were open.
- Web only: the phone app has no project task tabs.
