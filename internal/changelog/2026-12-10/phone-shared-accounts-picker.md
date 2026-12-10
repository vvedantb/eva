# Phone account picker lists shared teammate accounts in every chat

- The phone new quick task form now has the account choice in its model chip: own accounts, teammates' shared accounts and Team, as the web `QuickTaskModal`. Before, it had no account choice, so a quick task could not run on a shared account.
- Phone project chats now list the project owner's accounts (`userProviderAccounts.listForProjectOwner`), as web, with the project's account first. Before, they listed the viewer's own pool (`listSelectable`).
- New sessions and new quick tasks on the phone share one hook (`useNewWorkAccount`) for the list, the creator default and the carry-over on a model switch.
- The list rows, labels and grouping already come from the shared `toPickerAccounts` and render the same as the web picker. No backend change.
