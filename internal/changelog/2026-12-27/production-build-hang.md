# Production builds that never ended

## Before

- After the Convex deploy and the web build, `database.mjs` prints a performance sample. When the sample had data, the script did not end. Vercel then stopped the build after 45 minutes, so the web app was not released.
- The cause: on Vercel, the Convex CLI starts an error reporter that catches the stop signal and does not exit. The script waited for it.
- When the sample had no data, the script failed at once and the release went through. So some releases worked and others did not.

## After

- The script stops its log process with a signal that the process cannot catch.
- The build gives the sample 60 seconds at most. A sample can never hold up a release.
