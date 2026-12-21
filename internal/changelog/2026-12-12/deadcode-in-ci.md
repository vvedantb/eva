# Dead code check runs on every pull request

## Before

- `pnpm deadcode` (knip) exited 1: 3 unused files, 2 unused dependencies and 1 unused dev dependency.
- CI did not run it, so dead files and dependencies built up unseen.

## After

- Deleted `DevRedline.tsx` and `useSessionSettings.ts`, and the ADR row that named `DevRedline.tsx`.
- Removed `expo-sharing` from `apps/mobile`.
- `knip.json` names the `previewAuth` Vite entry and ignores `react-day-picker` (web) and `@babel/plugin-transform-react-jsx` (mobile), which load at runtime. `fmt`, `printf` and `agent-browser` join `ignoreBinaries`.
- `pnpm deadcode` exits 0 in about 2.7 s and runs in the `check` job. `.vvedantb-doctor.json` documents it.

## Research

- Knip flagged `previewAuth/main.tsx`, but `preview-auth.html` and the Vite build input use it.

## Decisions

- Rules stay as they were. Only real runtime uses went on the ignore lists.

## Follow-ups

- Knip hints list 29 redundant config entries (mostly mobile `ignoreDependencies`). Prune them in a separate pass.
