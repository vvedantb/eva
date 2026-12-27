# Own computers: lasting addresses, safe updates, and Macs stay awake

## Before

- A preview or terminal on your computer got a new address each time the connector restarted, also for the connector's own updates. Cloudflare refused new addresses for some minutes when many were opened.
- The connector loaded its newest version without a check. A broken version stopped every linked computer until the next one.
- The connector downloaded the latest `cloudflared`, whatever it was.
- A Mac went to sleep during a chat.

## After

- Each port of a chat keeps its address for the life of the chat, also after a restart. This needs `CLOUDFLARE_API_TOKEN` and `COMPUTER_PREVIEW_DOMAIN` in Convex. Without them, addresses work as before.
- A new connector version is on trial until it reaches Eva and Docker. After three failed starts the computer goes back to the last version that worked, and the Convex log says so. A later version gets its own trial.
- The connector checks the SHA-256 of its own code and of `cloudflared`, which has a fixed version.
- A Mac stays awake while it is plugged in and its lid is open. The last removal undoes this too.

## Decisions

- One Cloudflare tunnel for each linked computer, and one DNS record for each open port. One wildcard record is not enough, because it leads to one tunnel only.
- `COMPUTER_PREVIEW_DOMAIN` is a whole Cloudflare zone, because the free certificate covers one level below it. Use a domain that serves nothing else: previews run the code of a chat. A free zone holds 200 records.
- The API token needs Cloudflare Tunnel: Edit on the account, and DNS: Edit and Zone: Read on the zone.
- The address holds the container and the port, signed with the computer's token. So the connector needs no list, and it opens no port that Eva did not ask for.
- When Cloudflare's API fails, the chat gets an address for now, and the Convex log has the reason.
- A deleted chat or a removed computer also deletes its records and tunnel, with six tries.
- `/computer/runner.mjs` now serves a small loader, so computers that are already linked get the trial without a new set-up. Their first update has no older version to go back to.
- A backend change must keep the calls of the previous connector version, or that version is no help.
- The check of the connector's code finds a damaged download. It does not protect against someone who controls Eva's server.
- A Mac that was linked before this change stays as it was until it is removed and added again.
- Only an administrator can keep a Mac awake with its lid closed, so Eva does not try.
- `.github/workflows/computer-setup.yml` also tests the Mac part, and now runs on a push to main.
