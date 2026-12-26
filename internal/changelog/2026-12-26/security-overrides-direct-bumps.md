# Security overrides and direct bumps

## Before

- Security overrides pinned old releases: seroval 1.5.3, hono 4.12.25, undici 7.29.0, axios 1.18.0, fast-uri 3.1.5 and ip-address 10.3.1.
- ws overrides covered only three 8.x versions, and ws 7 stayed on 7.5.11.
- cross-spawn, proxy-addr, body-parser, qs and markdown-it had no override.
- `@modelcontextprotocol/sdk` was `^1.26.0`, shell-quote `^1.9.0`, cron-parser `^5.5.0` and happy-dom `18.0.1`.

## After

- Overrides pin seroval 1.9.4, hono 4.13.27, undici 7.30.5, axios 1.22.0, fast-uri 3.1.9 and ip-address 10.7.7.
- All ws 8 consumers use 8.23.4, and all ws 7 consumers use 7.5.14.
- New overrides pin cross-spawn 7.1.1, proxy-addr 2.0.8, body-parser 2.4.0, qs 6.16.1 and markdown-it 14.3.3.
- `@modelcontextprotocol/sdk` is `^1.32.3`, shell-quote `^1.12.0` and cron-parser `^5.10.7`.
- happy-dom stays on `18.0.1` (split to its own PR): `21.0.4` failed a web DOM test under Radix because of a stricter `Event` `instanceof` check.
