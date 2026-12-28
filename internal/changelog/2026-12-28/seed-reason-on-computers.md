# Why a prepared app on a computer lacks its data

## Before

- When a command failed while a computer prepared an app, the Computers page said only "the app's data is missing" or "a start command failed". Eva did not keep the reason.
- The Eva app's own seed gave up when the local database was still building its indexes. That build starts when the seed sets the app's settings, and takes longer on a slow computer. The import then failed three times in about a minute, and the copy had no data.

## After

- Prepared apps shows the error of the first failed command, after the text that says what is missing: for example "the app's data is missing: no space left on device". This applies to install, build, start, seed and stop commands.
- For an error that Eva does not know, it says where the log is: `/tmp/seedrun.log` in a new chat on that computer.
- Eva's seed waits up to 10 minutes while the local database builds its indexes. Any other error still gets three tries.
- Computers prepare their apps again once, so that the copies hold the data.

## Decisions

- Eva stores only text that matches a fixed list of errors (`_computers/failureReason.ts`), never another part of the log. A log can hold a person's data or a secret, and masks cannot find all of it. The full log stays in the copy on the computer.
- The seed commands do not change. Cloud chats compare them with their snapshot, and would load the data again at each start until the next build.
