# Prototype (not for merge): Jev decides when Eva answers a group chat without @Eva

- New per-project setting "Eva answers": "@Eva only" (default) or "Jev decides" (`projects.replyTriage`, set through `projects.setModelBudget`; web fields column and phone overview).
- With it on, a quiet person message in a group coordinator chat gets `replyTriage: pending` and a scheduled `_replyTriage/run.triage` call 8 s later. A newer post or Eva reply marks it `superseded`, so quick messages make one Jev call on the newest.
- Jev reads the last 10 posts (text only) and picks reply / offer / ignore plus a kind. `reply` under 0.6 confidence becomes `offer`. `reply` wakes Eva on the same row (`wakeEvaOnQuietMessage`, no second bubble); `offer` shows an "Ask Eva" chip (web and phone, `replyTriage.askEva`); `ignore` and failures stay quiet.
- `@Eva`, messages naming teammates, preview comments, automatic rows and Eva's rows never call Jev.
