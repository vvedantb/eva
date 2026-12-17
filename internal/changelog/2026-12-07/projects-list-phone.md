# Projects List on the phone

- The phone Projects section has a List | Board switch under the app picker, as the web Projects rail. The choice is saved on the device.
- List: each shown app with projects as a folding group of flat rows (working or question mark, title, unread dot, and "N need you" or the stage), then Finished (archived projects across apps, newest first, folded with its count). A tap opens the project.
- Board: the existing stage list (search, Options, stage sections, project cards).
- Web and phone take the row pill from one helper, `projectListPill` in `@eva/shared/projectView`.
- The phone app-group header (`AppGroupHeader`) is shared by Sessions and Projects.
