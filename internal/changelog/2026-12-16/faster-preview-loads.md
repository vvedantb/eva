# Faster preview links and sandbox startup

- Preview links and the Preview tab check again after 250 ms, backing off to three seconds while a server starts.
- The proxy preloads a compressed, privately cached annotation script and lets browsers negotiate compression for assets. HTML stays streamed and editable.
- Fresh proxies skip the shutdown delay and check for the expected target and version every 50 ms during initial startup.
