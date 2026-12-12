# Mention Eva in GitHub comments

- New built-in automation "Answer GitHub mentions": mention the Eva app in a pull request or issue comment and Eva answers there.
- Only people with write access can trigger it, and Eva ignores comments from bots, so it cannot reply to itself.
- Eva adds an 👀 reaction to the comment straight away, then reads the thread, does what it asks and replies in the same thread.
- On a pull request, changes are pushed to its branch; on an issue, changes open a new pull request.
- Mentions on different pull requests run at the same time; mentions on the same one run in order.
- Runs use the team credential, or the account picked on the automation.
