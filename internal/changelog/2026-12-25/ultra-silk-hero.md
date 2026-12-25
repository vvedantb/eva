# Ultra Silk hero backdrop

Replaced the landing hero's ProductHero+orbit with a Lutz-style dark-mode Ultra Silk composition:

- **LandingUltraSilkBackdrop.tsx**: SVG silk ribbons with violet/magenta gradients, blur filters (b60/b28/b12/b4), film grain overlay, fade-to-#060606, topDark radial, vignette — all ported from the reference.
- **LandingHero.tsx**: Rewritten with Instrument Sans headline over the silk, centered copy ("Think it. Sleep on it. / Eva gets it done."), and embedded glass-framed product preview with glow.
- **LandingTaskDetailMock.tsx**: Updated from QT- to SES- prefix; added two-column layout with Alex Kim comment thread ("On it — queued a session for Eva.").
- **globals.css**: Added `landing-hero-headline` utility for Instrument Sans.
- **LandingPage.tsx**: Loads Instrument Sans on mount for the new headline font.
- **LandingSections.tsx**: Removed LandingPreview (now folded into the hero).
- **landingContent.ts**: Updated headline to "Think it. Sleep on it. Eva gets it done." and subhead to "Cloud agents that run the tests and open the pull request."

Light mode keeps the existing `landing-atmosphere` fallback; silk is dark-only. Below-the-fold sections unchanged.
