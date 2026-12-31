# Deployment checks no longer reload every open list

- After a push, Eva checks for a preview deployment every 30 seconds for about 10 minutes. Each check saved its attempt number on the session, so every open sidebar and chat that reads that session loaded again although nothing had changed.
- The attempt number now travels only with the scheduled check. The session is saved only when its deployment status or link changes, or when the checks end.
- Eva checks as often and for as long as before.
