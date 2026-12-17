# Faster first reply after a sandbox resume

- Session startup loads the repo, the session and the sandbox client at the same time, not one after another.
- The backend checks whether the agent runner is ready every 250 ms, not every 1 s. The 60 s limit is unchanged.
- New logs time the agent launch's provider prep and the moment the prewarm action starts, to measure action cold starts.
