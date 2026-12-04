# CI reusable workflows inlined into Eva

- Eva no longer calls the shared workflows remote. The reusable app CI and Android APK release workflows live in `.github/workflows/ci-app.yml` and `.github/workflows/release-android-apk.yml` (copied from that repo at `78a9efbd` / `main`).
- Callers `ci.yml` and `release-android.yml` use local `uses: ./.github/workflows/ci-app.yml` and `./.github/workflows/release-android-apk.yml` with the same inputs and `secrets: inherit`. Check name stays `check / Check`; release tagging stays `eva-apk-*`.
- `vvedantb-doctor` still expects the old remote shared `ci-app` path for `ci-reusable-workflow` and `ci-commands`, so those two checks are waived with reasons in `.vvedantb-doctor.json`. The local file names keep `ci-runner` matching.
