# Docker in a computer's chat takes many connections at once

A chat on a person's computer has its own Docker, behind a small relay (`socat`) that starts it with the first program that connects. The relay let only 5 programs wait to connect. A tool that talks to Docker many times at once, such as `supabase stop` with ten containers, got "Cannot connect to the Docker daemon". While a computer prepared such an app, its stop command failed, and that ended the whole preparation after half an hour.

- 1,024 programs may now wait (`SERVE` in `computer-runner/chatDocker.ts`). The connector's test with a real Docker opens 40 connections at once. A chat that exists already keeps the old relay. The copies are prepared again once, so that they get the new one.
- A stop command that fails no longer ends the preparation of a computer. The save pauses the container, so nothing is missing from the copy. Prepared repos shows the failed command, and the copy is prepared again after a day. Cloud builds still end there.
- A preparation that failed rests for a day. When the app's commands changed since, the next new chat now asks for it at once.
