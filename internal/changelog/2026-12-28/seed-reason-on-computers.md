# Why a prepared app on a computer lacks its data

## Before

- When a command failed while a computer prepared an app, the Computers page said only "the app's data is missing" or "a start command failed". Eva did not keep the reason.
- The Eva app's own seed gave up when the local database was still building its indexes. That build starts when the seed sets the app's settings, and takes longer on a slow computer. The import then failed three times in about a minute, and the copy had no data.

## After

- Prepared apps shows the last error lines of the failed command, after the text that says what is missing. This applies to install, build, start, seed and stop commands.
- Eva's seed waits up to 10 minutes while the local database builds its indexes. Any other error still gets three tries.
- Computers prepare their apps again once, so that the copies hold the data.

## Decisions

- Eva stores at most three lines. It masks the app's secrets, tokens, email addresses, long numbers and quoted values that a database refused, and it drops lines that print a record. The full log stays in the copy on the computer.
- The seed commands do not change. Cloud chats compare them with their snapshot, and would load the data again at each start until the next build.
