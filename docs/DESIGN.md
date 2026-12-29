# Eva design principles

Checked against the code on 26 December 2026. [`eva-ui.md`](./eva-ui.md) holds the full conventions for app chrome, motion and surfaces.

## Package first

Use `@vvedantb/ui` and the other `@vvedantb/*` packages. Do not rebuild shared interface parts in this repository. `apps/web` pins `@vvedantb/ui` at 1.5.1.

Examples: `CenteredSpinner`, `Surface`, `Card`, `SidePanelTabs`, `Sidebar.RailGroup`, `ConfirmSkipHint` and the theme kit.

## Surfaces and tokens

- Tone defines cards and content containers. Do not add decorative hairlines or card shadows.
- Use theme tokens. Brand colour, radius and fonts are user settings, so never hardcode them.
- Use radius tokens such as `rounded-surface` and `rounded-control`.
- `scripts/design-check.mjs` fails new drift from its baseline, including raw `rounded-lg` and `rounded-xl`.
- Use the chrome names App rail, Sidebar panel, Sandbox rail and Sandbox card.

## Theme

| Surface | Behaviour |
| --- | --- |
| Signed-out `/` | Always dark |
| Signed-in app | Light, dark, neutral or system |

- Both landing variants use `markLandingRoot` (`apps/web/src/routes/_components/landing/markLandingRoot.ts`). It sets `data-landing` and the `dark` class on `<html>`, and restores the previous classes on exit. It does not change the saved theme.
- The app uses `ThemeModeProvider`, built on `createThemeProvider` from `@vvedantb/ui`. The saved theme syncs through `api.auth.getTheme` and `api.auth.setTheme`.

## Landing page

`VITE_NEW_LANDING=true` shows the full marketing page. Any other value, including unset, shows the compact one-screen page.

- Headline: "Think it. Sleep on it. / Eva gets it done." (`LandingHero.tsx`). Supporting copy comes from `landingContent.ts`. Keep it plain.
- The headline uses Instrument Sans (`landing-hero-headline` in `globals.css`). Instrument Sans is also a theme font option (`instrument-sans`).
- The full page has the Ultra Silk backdrop (`LandingUltraSilkBackdrop.tsx`). It is a static SVG: violet and magenta ribbons, blur filters, grain and a fade to `#060606`. The compact page does not have it.
- The hero has no WebGPU or WebGL path.

## Motion cost

Do not put `filter: blur()` or `drop-shadow()` on a continuously animated beam, and do not restore `.beam-halo`. It was removed after GPU measurements (`internal/changelog/2026-09.md`).

## Skipping delete confirmation

Holding Alt skips the confirmation dialog. The behaviour comes from `@vvedantb/ui`.

- `useRequestConfirm` and `requestConfirm` run the action at once when Alt is held or `event.altKey` is true.
- `ConfirmSkipHint` shows the platform Alt glyph only while Alt is held.
- `skipConfirmTitle` adds the hint to a tooltip.

Use these for new destructive menu actions, as for deleting a document, archiving a task or project, and PR actions.

## Components and state

- Keep client components to about 250 lines.
- A route-level `*Client.tsx` orchestrates. Its children live in `_components/`.
- Navigate with TanStack Router (`useNavigate` or `<Link>`), never by setting `window.location.href`.
- Keep filters and sort order in the URL with nuqs.
- React Compiler is on. Add `useMemo` or `useCallback` only for a proven need.
- Choose the owner of state before you reach for `useState` or `useRef`. Model stateful logic as a state machine.

## Copy

Titles first. See the interface principles in [`PRODUCT.md`](./PRODUCT.md).
