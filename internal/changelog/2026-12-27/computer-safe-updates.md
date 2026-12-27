# Own computers: safe updates, and Macs stay awake

## Before

- The connector loaded its newest version without a check. A broken version stopped every linked computer until the next one.
- The connector downloaded the latest `cloudflared`, whatever it was.
- A Mac went to sleep during a chat.

## After

- A new connector version is on trial until it reaches Eva and Docker. After three failed starts the computer goes back to the last version that worked, and the Convex log says so. A later version gets its own trial.
- The connector checks the SHA-256 of its own code and of `cloudflared`, which has a fixed version.
- A Mac stays awake while it is plugged in and its lid is open. The last removal undoes this too.

## Decisions

- `/computer/runner.mjs` now serves a small loader, so computers that are already linked get the trial without a new set-up. Their first update has no older version to go back to.
- A backend change must keep the calls of the previous connector version, or that version is no help.
- The check of the connector's code finds a damaged download. It does not protect against someone who controls Eva's server.
- A Mac that was linked before this change stays as it was until it is removed and added again.
- Only an administrator can keep a Mac awake with its lid closed, so Eva does not try.
- `.github/workflows/computer-setup.yml` also tests the Mac part, and now runs on a push to main.
- Previews and terminals keep their free, temporary addresses. Fixed ones need a separate domain, which costs money, because previews run the code of a chat and must not share a domain with Eva's sign-in. The code for them was on main for some hours (`e19744999`) and was removed; no computer used it.
