# First turn no longer stalls after a long cold boot

- A new sandbox now launches the agent for a staged turn at early-ready, and tries again once setup finishes. Before, a launch that failed during the clone was never retried, so the turn sat in "launching" until its lease expired about 15 minutes later.
