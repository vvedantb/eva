# Load the live preview while Eva tools start

- The iframe and standalone preview load the minified toolbar in the background. Eva still captures startup errors.
- The proxy compresses Eva scripts with Brotli or gzip and preloads recently used, versioned Vite React modules for up to two minutes.
