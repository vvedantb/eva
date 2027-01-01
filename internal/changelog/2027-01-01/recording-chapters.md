# Recordings have chapters and pass marks

## Before
- Eva posted recordings in chat with a plain video player. To find the moment that proves a change, you had to scrub through the whole video.

## After
- A recording opens in a large player on web and phone, with named chapters, a timeline split at each chapter and a tally such as "2 passed".
- The agent records with `/tmp/eva-record` (`start`, `step`, `check`, `stop`), which the sandbox callback installs. It also turns on a visible pointer.
- Chapters are stored on the message (`mediaChapters`) and follow a capture into project chats and comment threads.
- Recordings without chapters keep the plain player.

## Research
- The sandbox wall clock jumped while recording: one 1,200 ms wait measured 2,079 ms. Chapter times use `/proc/uptime`, and each sampled chapter then matched its frame.

## Decisions
- A pass mark needs a real check: `check` only runs `agent-browser wait`, and refuses a plain delay. An agent cannot mark a step as passed by hand.
- Only named steps are listed. Automatic "Click" chapters, as in the product that inspired this, tell the viewer nothing.
- A failed check stays in the recording with a red cross, so a real failure is visible.

## Follow-ups
- Play the still parts of a recording faster.
- The phone player is type-checked but has not been run on a device.
