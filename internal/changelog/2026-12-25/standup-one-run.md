# The unread standup check reads one run

- The check behind the unread mark on Today now stops at the newest published standup. Before, it read the last 31 successful runs to use one.
- Results are the same. This saves database bandwidth on a small path; nobody will feel a speed-up.
