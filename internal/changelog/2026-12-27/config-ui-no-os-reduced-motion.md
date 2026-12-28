# No OS reduced-motion gates

## Before

- `@vvedantb/config` `^0.34.0` and `@vvedantb/ui` `^2.0.3`.
- Some web and preview-annotation styles changed motion to follow the OS reduced-motion setting.
- CI did not check CSS for the OS reduced-motion media query.

## After

- `@vvedantb/config` `^0.35.0` and `@vvedantb/ui` `^2.1.0`.
- CI runs `vvedantb-check-no-reduced-motion`.
- Web and preview-annotation styles no longer use `prefers-reduced-motion`, `motion-reduce` or `motion-safe` gates.
- The in-app "Disable page animations" toggle stays.
- `previewCommentsUi` and `previewAnnotationScript` generated files are rebuilt. The `previewCommentsUi` bundle still contains the OS media query from the Sonner toast library.

## Decisions

- Mobile motion behaviour is unchanged and still follows the OS setting. Its only change is the `@vvedantb/config` bump.
