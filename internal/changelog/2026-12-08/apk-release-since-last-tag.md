# APK auto-release: ship every phone change since the last published APK

- On 08 Dec 2026 the pending releases for #1857 and #1858 were cancelled (one pending run per concurrency group). The run for #1859 compared only `github.event.before..github.sha`, saw no phone change and skipped. Those changes reached no APK.
- The `pathspecs` gate in `release-android-apk.yml` now diffs from the commit of the last published release (highest non-draft `<tag_prefix><semver>` tag, from `gh release list`) to `github.sha`.
- No published release, or a release commit that is not an ancestor of `github.sha`, releases.
- Tag pushes, `workflow_dispatch`, `release_on: feat` and an empty `pathspecs` behave as before. `release-android.yml` (manual, no `pathspecs`) is unchanged.
- No concurrency change: a cancelled pending release is now safe, because the next run that releases sees all unreleased changes.
- Dry run of the step for `eva-apk-0.1.253` (9d882f6b0) to 5acd18e39: 14 APK input files changed, so it releases. The old gate found 0.
