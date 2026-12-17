# Computer tab can stream with voxl

- New Convex env var `DESKTOP_STREAMER`. `voxl` streams the sandbox desktop with [voxl](https://github.com/tembo/voxl) 0.4.1 (H.264 over WebSocket). Unset or any other value keeps websockify + noVNC, so the var is also the kill switch. No schema change, so neither path needs a migration to remove.
- `VercelDesktop.start` returns the streamer that serves the internal desktop port. `toggleDesktopServer` passes it to `DesktopPanel`, which loads `vnc_lite.html` for noVNC or `/` for voxl. `StartResult.transformUrl` lets a start choose the viewer URL in `SandboxIframeService`.
- A healthy Xvnc display only gets its viewer swapped (var changed, or the viewer died), so Chrome keeps running. Before, a dead viewer also restarted Xvnc.
- The binary comes from the `voxl-v0.4.1` release on this repo, built on the Vercel `universal` Ubuntu image and sha256-pinned in `voxlInstall.ts`. voxl runs on loopback behind the auth proxy, with its own login, audio, microphone and file transfer off. Where it cannot install or start (AL2023 snapshots, download or checksum failure), the desktop falls back to noVNC.
- Known risk: a benchmark on 7 December 2026 saw clicks take up to 4 s to show on a still screen over a slow link ("client stalled … resyncing"), in 0.3.2 and 0.4.1. It may be the test proxy.
