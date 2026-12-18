# Direct preview links: comment drawer no longer empty on older sandboxes

- The comment UI now reads its Convex URL from the bundle route (`/preview-comments/ui.js` sets `__evaPreviewCommentsCloud`), not from the proxy session.
- A sandbox proxy started before #2139 has no `cloud` in its session. It fetched the new UI and connected to nothing, so pins showed but the drawer stayed empty.
- The `cloud` claim is gone from the preview grant, the proxy cookie and `EvaSession`.
