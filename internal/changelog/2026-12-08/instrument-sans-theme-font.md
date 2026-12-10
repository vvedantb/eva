# Instrument Sans theme font

- Added "Instrument Sans" to the theme font picker on web. It loads from Google Fonts like the other picker fonts, and the first-paint script in `index.html` knows it.
- `fontFamilyValidator` gains an `instrument-sans` literal. This needs the prod Convex deploy before anyone can save it.
- The phone has no font picker (only accent), so it has no change. It already bundles Instrument Sans for its own UI.
