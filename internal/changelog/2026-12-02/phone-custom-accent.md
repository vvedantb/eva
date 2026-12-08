# Phone: the web's custom accent, picked in Settings and painted everywhere

- Settings gains "Customize": the web Theme page's accent swatches (each accent's dot and name, the picked one ringed and checked). A pick paints at once and saves to the account (`auth.setCustomTheme`), so the web and other phones follow; a pick on the web paints the phone too (`CustomThemeSync`).
- The web's accent tables (`ACCENT_COLORS`, presets' tokens, `resolveCustomTheme`) move to `@eva/shared/themeTokens`; the web re-exports them.
- `applyEvaAccent` (`@eva/shared/evaTheme`) overlays the accent on `EVA_THEME` as the web's `applyCustomThemeVars` does (brand fill and text to `primary`, `primaryForeground`, `ring`; soft fill to `accent`, `accentForeground`; light half for light, dark half for dark and neutral), and the kit's `primary` follows through `configureTheme`.
- Screens read `EVA_THEME` through compiler-memoised values, so the root stack's `screenLayout` remounts each screen's content when the accent changes (`AccentRepaint`); the navigation history stays.
- Not on the phone: the web's font, letter spacing, radius and presets (the phone ships one font and the kit's radii).
