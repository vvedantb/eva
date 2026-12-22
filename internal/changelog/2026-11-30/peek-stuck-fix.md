# Sidebar hover no longer gets stuck

- Hovering the Inbox tile (and Sessions with Chrome-style session tabs on) froze the hover sidebar until a refresh. Those pages have no sidebar panel, so the panel hid, and the package `Sidebar.Aside` stops listening for hover while the panel is hidden, so the peek could never close or reopen
- Those tiles now pass `peek={false}`: hovering them closes the peek like empty rail does
- `docs/eva-ui.md` no longer mentions the retired `sidebarHoverPin` flag or the "Hide sidebar" tile
