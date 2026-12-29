# Docker disk is right, and follows a delete at once

## Before

- After Free up space, the Docker disk number on the Computers page changed only at the next count, up to 10 minutes later.
- On a Docker with containerd's image store (new installs from Docker 29), each chat's own files counted twice.

## After

- The computer counts again after each deleted chat or prepared copy, and sends the number at once. In a test, the page showed it about a second after each delete.
- The first count after the connector starts is also sent at once, not with the next heartbeat.
- Each chat's files count once with both kinds of storage.
- The message says only that the computer deletes the files now.

## Decisions

- The count every 10 minutes stays. Docker reads through all the files for it, so a shorter interval would keep the computer busy.
- One count runs at a time. A delete during a count makes it count once more.
