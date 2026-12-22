# Project preview: Stop item

- The preview's tools menu (web) has a Stop item while the project preview runs; the phone's ready screen has a Stop button. Both call `projects.stopPreview`.
- `projects.previewStopped` marks a stop by the person. `projectPreviewState` then reads `stopped`, and `projectPreviewAutoStart` never starts it, also after a reload or on another device.
- Start (the asleep screen's wake button, or the coordinator's `start_project_preview`) clears the mark.
