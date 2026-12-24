# Six more races found with TLA-ts model checking, round 11

- An answer to an agent's question no longer gets lost when the network drops the reply to the sandbox. The agent used to wait up to 10 minutes, and the question then came back.
- An answer given while the question is being sent again is kept.
- The first answer to a question stands. A second one, from another person or from Manager Ave, is refused. It used to replace the first without a word.
- An answer to a question that has closed is refused. It used to be dropped and reported as sent.
- A project coordinator can no longer delete or edit a session that started, or opened a PR, just after the check. The check now runs inside the change (`coordinatorGuards`).
- A session or project that Manager Ave created is no longer reported as failed when only the watch on it fails. The agent could create it twice.
