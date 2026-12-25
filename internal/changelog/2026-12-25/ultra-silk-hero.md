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

## Follow-ups

Fixed two visual mismatches vs the reference:

- **Nav seam**: `SiteHeader`/`FloatingBar` (`@vvedantb/ui`) renders a `h-[4.25rem] sm:h-[4.5rem]` layout spacer before the fixed pill nav, so the hero section (and its silk backdrop) used to start below that spacer, leaving a solid `#060606` strip with a hard seam behind the nav. The full (non-compact) `LandingHero` section now pulls up under the spacer with `-mt-[4.25rem] sm:-mt-[4.5rem]`, and the content wrapper's top padding grows by the same amount so the headline/CTA stay put while silk now paints from y=0.
- **Preview frame**: widened the glass preview wrapper to `max-w-[1056px]` (reference is 920px at `zoom:1.15`). `LandingTaskDetailMock.tsx` now renders the chrome bar (dots / repo · session id / "Sandbox live") as a sibling above the opaque body instead of inside it, so it sits on the translucent glass frame and the violet silk bleeds through behind it in dark mode, matching `02-eva.html`'s `.fbar` sitting on `.frame` with only `.fbody` opaque. The chrome bar keeps a `#060606` background in light mode (`dark:bg-transparent`) to preserve its prior light-mode look.
