# Nine more races found with TLA-ts model checking, round 8

- Leaving a field you did not edit no longer puts its old value back over a teammate's change. This covers automation title, prompt and issue label, app instructions, display name, deployment project, connection scopes, custom tabs, document titles, task titles and descriptions, and project context (`useDraftField` in `@eva/shared/draftField`).
- A teammate's change to a connection scope or tab name no longer wipes what you are typing in that field.
- Two quick edits of one custom tab both stay. `appTabs.update` changes only the fields it gets.
- The subject and body of a run email save on their own, and a new run's draft no longer shows, or saves, the text of the run before it.
- Text typed while a variable or a routed reply is being sent is no longer wiped: the box waits for the save.
- Deleting one variable no longer closes the dialog of another one you opened meanwhile.
- Editing a plan while it saves keeps the editor open.
- Clearing "Deployment project" now clears it. Before, the empty value was ignored.
- A failed save keeps your text in the field, and a failed save or delete of a provider key now shows an error.
