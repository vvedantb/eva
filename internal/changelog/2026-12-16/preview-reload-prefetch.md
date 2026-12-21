# Start preview work earlier on browser reload

- A visible preview leaves a short-lived tab-local hint on page exit. On reload of the same route Eva preconnects early, then requests fresh access as soon as authentication settles.
- Hovering or focusing the Preview tab can prepare a verified running preview. The speculative request never starts a sandbox, launches a proxy or schedules recovery. Missing or unavailable previews use the normal loader when opened.
- Only an in-memory result matching the signed-in session, repository, sandbox and port can be used, once, within eight seconds. Storage never receives preview grants or app page URLs.
- Stream gzip for large uncompressed scripts and styles when allowed. Preserve upstream encoding, range and no-transform rules.
