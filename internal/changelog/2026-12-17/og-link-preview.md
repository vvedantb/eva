# OG link preview image

## Before

Link previews for `eva.vedantb.com` had no dedicated `og:image` / Twitter large-image card, so shares fell back to a blank or generic preview.

## After

`apps/web/public/og.png` is a 1200×630 dark-shell mark + wordmark preview (vhub-style), and `apps/web/index.html` sets absolute Open Graph and Twitter Card tags pointing at `https://eva.vedantb.com/og.png`.

## Decisions

- Match vhub's centered squircle + wordmark composition with Eva's real disc-star geometry and Geist wordmark, plus one short tagline.
- Render once with headless Chrome from a throwaway HTML template; commit only the PNG and meta tags.
