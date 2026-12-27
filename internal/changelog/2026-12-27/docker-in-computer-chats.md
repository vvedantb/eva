# Docker works in chats on own computers

## Before

- A chat on a computer is a container, and nothing in it could start Docker. Apps with Supabase or `docker run` in their commands did not start there, and their data did not load.

## After

- `docker`, `docker compose`, `docker build` and the Supabase CLI work in these chats, as in the cloud. Ports show on `localhost`, and files of the repo can be mounted.
- Docker starts with the first program that uses it, so other chats need no memory for it.
- The copy that a computer prepares also keeps the containers, images and volumes. New chats share its image layers, so a chat of an app with Supabase does not take 9 GB more.
- A fork of a chat gets its Docker data too.
- Computers prepare each app again once, for the new copy.

## Decisions

- The Docker in a chat is rootless and runs in the chat's own container (`computer-runner/chatDocker.ts`). A privileged container would give an agent with `sudo` the whole computer.
- The usual advice for rootless Docker in a container also opens all of `/proc`. That gives `sudo` in the chat a way out, so `/proc` stays closed, except `/proc/sys/net`, which belongs to the chat's own network. A small `runc` wrapper lets the inner containers use the chat's `/proc`.
- Each computer tests itself before its chats get Docker (`computer-runner/walls.ts`): a chat that can mount a new `/proc` or `/sys` could change the computer. If the test fails, chats run there without Docker, as before.
- Windows failed that test. WSL puts each Linux on top of its own start file system, whose open `/proc` stays below, and the kernel counts it. Eva's Linux now starts Docker without the hidden file systems (`computer-runner/wslLinux.ts`). A computer from before gets this from the connector, and Docker starts again when no chat is awake, or else with the computer.
- What changes for safety: a chat may now make its own namespaces, so more of the Linux kernel is open to it than before. On Windows and macOS that kernel is the one of the private Linux, not of the computer.
- The list of kernel calls that a chat may use is Docker's own default (`computer-runner/seccomp.json`) plus the calls for namespaces and mounts. So sockets to the computer below a virtual machine (`AF_VSOCK`) and to the kernel's crypto (`AF_ALG`) stay closed.
- Docker's data is in a volume, because overlay layers cannot be in the files of a container. The connector pauses the chat for the time of a copy, so no database is half copied.
- Ubuntu allows namespaces only with an AppArmor profile, which the set-up now loads. A Linux computer from before must run the set-up again. Until then, its chats have no Docker, as before.
- Memory and CPU limits of the inner containers have no effect. The limit of the chat counts.
- One chat is copied one time after the other, and commands to it wait for the copy. When the connector starts, it removes what a broken copy left.
- Unused images are now deleted one by one. Docker's `prune` broke each save that ran at the same moment: 6 of 6 in a test. This was also so before Docker worked in chats.
- `Computer set-up` in CI now runs a real chat with Docker on Windows (WSL) and Ubuntu.
