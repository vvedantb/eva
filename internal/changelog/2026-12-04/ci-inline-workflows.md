# CI workflows inlined from vvedantb/workflows

- Eva no longer calls `vvedantb/workflows`. The reusable app CI and Android APK release workflows live in `.github/workflows/_ci-app.yml` and `.github/workflows/_release-android-apk.yml` (copied from that repo at `78a9efbd` / `main`).
- Callers `ci.yml` and `release-android.yml` use local `uses: ./.github/workflows/_…yml` with the same inputs and `secrets: inherit`. Check name stays `check / Check`; release tagging stays `eva-apk-*`.
