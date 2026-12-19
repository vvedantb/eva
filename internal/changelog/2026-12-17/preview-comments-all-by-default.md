# Preview comments drawer opens on "All comments"

- Cause: `previewComments.list` has no author filter; the web drawer and the direct-link drawer opened on "On this page", so comments a teammate left on another page were hidden, while the toolbar count included them.
- Both drawers now open on "All comments" (grouped by page). "On this page" is one tap away. The phone sheet already showed all.
