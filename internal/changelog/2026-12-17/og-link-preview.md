# OG link preview image

## Before

Link previews for `eva.vedantb.com` had no dedicated `og:image` / Twitter large-image card, so shares fell back to a blank or generic preview.

## After

`apps/web/public/og.png` is a 1200×630 Synara-style preview: icon tile row (Eva + Claude/OpenAI/Cursor/Vercel/GitHub), landing headline “Think it. Sleep. / Eva gets it done.”, compact lede subline, purple→blue halftone dome, and footer mark. `apps/web/index.html` sets absolute Open Graph and Twitter Card tags pointing at `https://eva.vedantb.com/og.png`.

## Decisions

- Match Synara’s craft (tiles, two-line headline, halftone horizon) rather than a minimal centered logo card.
- Use real brand SVGs from `public/brands` / stageshow and landing copy from `LANDING_HERO`.
- Render with headless Chrome from a throwaway HTML template; commit only the PNG and meta tags.
