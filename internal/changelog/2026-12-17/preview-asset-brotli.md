# Compress preview JavaScript and CSS with Brotli

- Both preview modes prefer Brotli when accepted and retain gzip support.
- Reuse compressed bytes for identical assets within each proxy. Check the upstream content on every request so edits take effect immediately.
- Stream large and private assets without caching them.
