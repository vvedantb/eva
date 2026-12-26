# One turn can run for 8 hours

## Before

- A turn stopped at 3 hours, with a backstop at 3.5 hours.
- The agent's login for Eva's tools expired after 8 hours.

## After

- A turn stops at 8 hours, with a backstop at 8.5 hours.
- The tool login lasts 24 hours, like the sandbox's other logins.

## Decisions

- Rejected a 9 hour login: it is issued once per warm agent process, which can serve turns for many hours.

## Follow-ups

- A process kept busy for more than 15.5 hours could still outlive its logins during a full-length turn.
