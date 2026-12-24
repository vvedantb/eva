# One more race found with TLA-ts model checking, round 13

- A session that starts other sessions now joins their project even when its own turn runs for more than an hour. Eva used to stop waiting after an hour, so the session stayed outside the project it started (`addSessionWhenIdle`).
