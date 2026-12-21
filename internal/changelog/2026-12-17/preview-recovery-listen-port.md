# Preview relaunches the dev server after a sandbox resume

`ensureSessionPreviewServices` compared the session's logical `devPort` (3000) with the listen port (13000) it receives from the Preview poll, so it always stood down for apps on 3000. It now compares `vercelAppListenPort(devPort)`. Test: `previewRecoveryRelaunch.test.ts`.
