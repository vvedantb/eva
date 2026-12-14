# No more @vvedantb/ui overrides

- Deleted the `@eva/ui` package: `evaUiConfig` (every class, delay, icon and brand override), `EvaUiProvider` and `evaCn`. Every component now renders with the `@vvedantb/ui` 0.77.0 defaults
- All 231 `cn` imports now come from `@vvedantb/ui`
- Removed the `t-tabs-pill`, `t-accordion-content`, `t-collapsible-content` and `t-slider-thumb` utilities, which only the overrides used
- Known gaps to fix by hand: the Eva spinner mark and the "Churning" loading label, the Eva thinking icon, the CodeBlock fallback, menu height cap on desktop, tooltip text size, and the press feedback classes on Checkbox, Carousel, ThemeSwitcher, Queue, TraitsPanel and ModelPicker
