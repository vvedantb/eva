# Track startup and preview performance

- The Startup and preview benchmarks job compares median and p95 timings on pull requests and main. It keeps JSON samples for 30 days.
- Measure the authenticated shell, iframe open and reload, both external handoffs and the generated Node proxy. See packages/backend/scripts/startup/README.md for the test boundaries.
- Fixed existing startup and proxy CI errors. Marked Linux unshare as a system binary for the existing task benchmark.
