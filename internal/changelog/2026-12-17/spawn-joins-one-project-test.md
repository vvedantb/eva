# Test that spawns from one session share one project

- A backend test starts three sessions from one standalone session while it is mid-turn. It checks that they create one project and that all three join it.
- A second case checks that the source joins the same project once idle, and that later spawns follow it.
- Without the #2044 guard, the first case fails with three projects.
