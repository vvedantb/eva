# Web: smaller first load, faster landing LCP

- Initial JS (entry plus modulepreloads, gzip) drops from 396 kB to 342.6 kB, and from 98 to 60 files. Signed-in boot (initial plus `AppShellChrome`) drops from 536.9 kB to 506.8 kB.
- Lazy now: the onboarding wizard (`WelcomeSetupGate` in `ClientProvider` loads it only when `getOnboardingStatus.show` or the dev preview is on), `PreviewMiniPlayer` and `PreviewIframeHost` at the root, and `PrCloseDialog`. "Close without merging" prefetches the dialog on hover and focus (`preloadPrCloseDialog`).
- `prefetchSession` imports `transcriptLiveArgs`/`transcriptTailArgs` from `@eva/shared`, not from `useChatTranscript`. The session route loader no longer pulls the chat hook and `use-stick-to-bottom` into the entry graph.
- Landing: everything below the hero (and the footer) moves to `landing/LandingSections.tsx`, one lazy chunk. Markdown, KaTeX, Shiki and the demo previews no longer load before the hero paints. Throttled LCP (Lighthouse mobile, median of 6): compact page 8.9 s → 5.0 s, full page 9.3 s → 5.0 s.
