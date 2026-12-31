# MCP and connector requests no longer wait for a Node cold start

- Eva checks a sandbox token and finds the connector's sign-in inside the HTTP action. Before, each request started two Node actions first, which took 2.1 seconds or more in the slowest 5% of connector requests.
- The same tokens are accepted and refused as before. The session is still checked on every request, so a closed session loses access at once.
- Stored secrets keep their format. One WebCrypto implementation now reads and writes them in both runtimes.
- A connector request decrypts only that connector's keys, not every env var of the repo.
- Provider token refreshes, Clerk's opaque tokens and Eva's own MCP tools still run in Node.
