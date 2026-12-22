# Preview comments: injected card and drawer match the new UI kit

- `@vvedantb/ui` 0.106 changed buttons (weight 500), segmented tabs (3px inset, round track) and textareas (field background, focus border). The direct-link card and drawer now match.
- New theme token `inputBackground`; the theme reader uses the kit's `--tabs-bar-bg` and `border-focus-border`.
- `pnpm preview:parity` blurs focus before measuring, so a focused field no longer counts as a difference.
