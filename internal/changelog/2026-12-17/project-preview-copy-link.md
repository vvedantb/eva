# Project preview: Copy link and stable open-in-new-tab

- New wake kind `project-preview` (`/p/project-preview/<projectId>`) opens the project's shared preview. It resolves through the hidden `projectPreview` session, and starts it through `projects.startPreview` (which creates the session on first use and refuses a Done or deleted project). The `project` kind still wakes the coordinator sandbox.
- The web project Preview tab passes this link as `externalHrefForPath`, so its tools menu shows Copy link and open in new tab no longer uses the raw sandbox URL.
- Copy link and the stable new-tab links on session and task previews (and the editor, desktop and custom tabs) no longer depend on idle pause being on: the wake page starts a stopped sandbox in both modes.
- `previewWakeUrl` in `@eva/shared` builds the full link for web, phone and the MCP `get_preview_url` tool. The MCP tool keeps its idle-pause gate.
- Phone project Preview: "Open preview" opens the stable link, and a new "Copy link" button copies it.
