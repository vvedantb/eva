# Floating agent browser

## Before
- The agent's browser was visible only in the Browser tab, so a closed side panel hid what the agent did.

## After
- With the Floating agent browser experimental flag on, the web app shows the browser in a small window while the agent browses and the Browser tab is out of view.
- The window is view only. It can be moved, resized and closed, and it opens the Browser tab.
- It works in sessions, project chats and project task chats.

## Decisions
- The flag is off by default.
- Closing the window hides it until the agent next takes the browser.
- The window reuses the preview mini player frame, with its own saved position.
- The Browser pane unmounts while the window shows, so only one viewer is connected.
