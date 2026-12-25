# Ultra Silk hero backdrop

Replaced the landing hero's ProductHero+orbit with a Lutz-style dark-mode Ultra Silk composition:

- **LandingUltraSilkBackdrop.tsx**: SVG silk ribbons with violet/magenta gradients, blur filters (b60/b28/b12/b4), film grain overlay, fade-to-#060606, topDark radial, vignette — ported from the reference HTML.
- **LandingHero.tsx**: Instrument Sans headline over the silk, centered copy ("Think it. Sleep on it. / Eva gets it done."), glass-framed product preview.
- **LandingTaskDetailMock.tsx**: SES-142 session wording, Code Review badge, two-column activity + Alex Kim thread ("On it — queued a session for Eva.").
- **globals.css**: `landing-hero-headline` utility for Instrument Sans.
- **LandingPage.tsx**: Dark page ground `#060606` for a seamless fade.
- **index.html**: Instrument Sans font link.
- **LandingSections.tsx**: Preview folded into the hero (below-the-fold sections unchanged); removed unused `LandingPreview.tsx`.
- **landingContent.ts**: Locked headline/subhead copy.

Light mode keeps `landing-atmosphere`; silk is dark-only.
