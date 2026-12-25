# A failed Convex push is reported at once

- When the Convex push fails during a session start, the "Sandbox startup unfinished" warning now comes at the next 10 s check. Before, it came after 6 minutes.
- Eva looks for two failures in the log: schema validation, and an auth env var with no value. Any other fault still waits for the 6-minute limit.
- She does not warn while a retry runs, or before the startup commands end, because those can fix the push. Project previews keep the full wait, as their sync commands can fix it too.
- The warning detail now starts with "Convex functions failed to push. A later push can still succeed."
- A sandbox prepared for a first turn now clears "services still starting" when its startup commands end. Before, the flag stayed until the next start, which held back this warning and preview repairs.
