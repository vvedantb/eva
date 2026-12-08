# Attachments: any file type

- Every chat composer, quick task and task "Attach files" picker, on web and phone, now accepts any file type (.doc, .docx, PDF, zip…). The 10 MB and 5-file limits stay. The image-only "Add photos" picker does not change.
- One shared rule in `@eva/shared/attachmentLabels`: the allowlist (`isAllowedAttachmentFile`) is gone. The MIME-to-extension map, sandbox path and prompt note moved there too, so the CLI launch path and the daemon share them.
- The map now knows document types, so a .docx lands as `/tmp/eva-attachment-<n>.docx` (not `.bin`). The prompt note tells the agent to convert documents with a shell tool when needed.
- Chips: other files use the generic file icon. Only text chips open the text viewer; in a sent message, any other file opens in a new tab (web) or the browser (phone).
