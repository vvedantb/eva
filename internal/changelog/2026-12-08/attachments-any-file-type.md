# Attachments: any file type

- Every chat composer, quick task and task "Attach files" picker, on web and phone, now accepts any file type (.doc, .docx, PDF, zip…). The 10 MB and 5-file limits stay. Image-only pickers outside chat (logos, avatars) do not change.
- One "Attach files" entry replaces "Attach files" + "Add photos". Web: one menu item, one picker (`IMAGE_ATTACHMENT_ACCEPT` is gone). Phone: `useAttachments.attach` opens the system picker on Android; on iOS it first asks Photos or Files in the native action sheet, because the iOS Files picker cannot browse Photos. The phone task "Attach files" button opens it directly (no one-item menu).
- One shared rule in `@eva/shared/attachmentLabels`: the allowlist (`isAllowedAttachmentFile`) is gone. The MIME-to-extension map, sandbox path and prompt note moved there too, so the CLI launch path and the daemon share them.
- The map now knows document types, so a .docx lands as `/tmp/eva-attachment-<n>.docx` (not `.bin`). The prompt note tells the agent to convert documents with a shell tool when needed.
- Chips: other files use the generic file icon. Only text chips open the text viewer; in a sent message, any other file opens in a new tab (web) or the browser (phone).
