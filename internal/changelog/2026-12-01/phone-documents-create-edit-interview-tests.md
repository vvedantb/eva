# Phone documents: create, upload PRD, edit, Interview, Generate Tests, HTML tab

- Projects tab → Documents has the web "+" (`/doc/new`): a title and Create Document, or "Upload PRD instead" (pick a .md / .txt file, or paste and "Upload from paste"); the new doc replaces the screen.
- The doc screen's Options add Edit (title and Markdown in a sheet, saved with `docs.update`), Interview Me and Interview History (`/doc/interview`, the web `DocInterviewDialog` flow with the kit `ChoiceQuestion`), and Generate Tests behind the web confirm; while Eva works, the web "Processing PRD..." / "Generating tests..." strip with Stop shows. The web Markdown | HTML tabs show the doc's HTML in a WebView.
- Shared: `@eva/shared/docAuthoring` holds the PRD title rules and the interview parsing (zod); the web Documents sidebar and `DocInterviewDialog` use it.
- Not on the phone: the Suggesting mode, version history and presence; a new comment thread still starts from a text selection on the web.
