# Project Details moved into the sandbox panel

## Before
- Details was a full page in the project's top tab row, so opening it hid Eva's chat and the panel.
- A project with no Eva chat yet showed only its task list on the right, with no tabs.

## After
- Details is the second tab of the panel, after Tasks, so it opens beside Eva's chat. The top row holds only chats.
- It shows two columns when the panel is wide enough and one when it is narrow.
- Old `/details` and `/overview` links open the new tab.
- A project with no Eva chat yet has Tasks and Details tabs (`ProjectStarterPanel`).

## Decisions
- Tasks stays the default tab, because it is the one a project is used for most.
- An open task shows its own tabs, so Details needs the Eva tab first.
- The phone already has all project tabs in one row, so it did not change.
