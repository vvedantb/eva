# Benchmarks compare base and branch on the same runner

- The benchmark check failed pull requests that changed nothing it measures. It compared them with numbers cached from other CI runners, and those differ in speed by up to 50%.
- Each benchmark job now measures the base commit first, then the branch, on one runner. The cached history of main's last 5 runs is gone.
- Each job takes about 45 seconds longer.
