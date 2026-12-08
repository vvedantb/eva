# "Needs you" counts only tasks waiting on you

- A project task shows under "Needs you" only when it waits for a person (`projectTaskNeedsYou`: a question to you, review, usage limit, a second failure, a stop, a closed PR) or is in review.
- A task waiting on Eva (a question to its coordinator, or a first failure Eva will retry) now shows under "Working". Its second line says "Asks Eva: …", "Waiting for coordinator" or "Run failed, Eva will retry".
- Every count of "Needs you" follows: the project's task list, the board cards, the Sandbox panel badge and the Projects sidebar pill on web and phone.
