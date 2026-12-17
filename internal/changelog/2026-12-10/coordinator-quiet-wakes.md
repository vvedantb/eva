# Quiet coordinator wake turns; no deploy-bot wakes

- New coordinator tool `quiet_reply`. On an automatic "[project-update]" turn that needs nothing from the person, the coordinator calls it and replies in one line. The reply row gets `messages.quietReply: true`.
- A quiet reply folds into the grouped "Project update" line on web and phone (`findSystemLineGroups` in `@eva/shared/coordinatorExchange`). "View" lists it as "Reply from Eva · View message". `isSystemSentMessage` now covers quiet replies, so both apps draw them as system lines.
- Only a wake turn can be quiet: the tool refuses a turn a person's message started or reached. A person's instant send during a quiet turn clears the flag, so a reply that may answer a person always shows in full.
- Coordinator rules and the wake footer tell the coordinator to reply in full only for a decision, a question, a merge-ready PR, a failure or asked-for news.
- Deploy-preview bot comments (`vercel[bot]`, `netlify[bot]`, `cloudflare-workers-and-pages[bot]`) no longer wake any PR watch. One shared rule: `isDeployPreviewBot` in `@eva/shared/deployBots`, used by `collectFeedback` and the webhook activity check. Review bots still wake.
- No migration: the new field is optional.
