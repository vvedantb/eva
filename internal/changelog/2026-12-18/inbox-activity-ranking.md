# Load recent Inbox conversations first

- Order read records by latest activity, checking access and participation before returning the top 50. New activity can surface a chat even when its read record is older than the previous 300-row scan.
- Skip thread replies and task events in the message index, and share repeated notification lookups within a request.
- Backfill existing read records with dataMigrations:rankInboxReads after deployment. Records without a rank are checked first during rollout.
- Exercise 500 read records in five repositories in the CI scale benchmark.
- Web and mobile reuse the existing Needs You subscription and combine it with separate live conversation and alert queries. Older clients can still request the combined list.
