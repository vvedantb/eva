# Phone tabs: Today in the Inbox, Reviews as a tab, Settings behind a gear

- The tab bar is Inbox, Sessions, Projects and Reviews. Reviews was a Sessions section; it is a tab of its own (`app/(tabs)/reviews.tsx`), hidden in simple view (`href: null`), as before.
- Today moved from Projects to the Inbox: pills Inbox | Today, shown only while the repo's Daily standup is on or has history (`useShowsToday`); without Today the Inbox has no pills.
- Settings is a stack screen (`app/settings`) with Back, opened by a gear at the end of every root header (`SettingsButton`).
- Links follow: search maps `reviews`, `today` and `settings`; a PR review's Back falls back to `/reviews`.
