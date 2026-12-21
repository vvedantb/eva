# Preview comments send the element's source file and a selector that matches only it

## Before

- The selector could match several elements: it kept 2 classes, stopped at the first id (even a duplicate or a React `useId` id) and never checked the page.
- The React chain had 3 names, skipped `forwardRef`/`memo` components and gave no source file.
- The prompt left out attributes, the text the user highlighted and the element's box; "Copy for Eva" used a third, smaller format.

## After

- `preview-annotation-src/selector.ts`: `generateSelector` builds segments (stable id, `data-testid`/`data-test`/`data-qa`/`data-cy`, classes, `:nth-of-type`) and grows the chain until `querySelectorAll` returns only the element; otherwise it uses the full `previewElementPath`.
- `preview-annotation-src/react.ts`: `resolveElementSource` reads React 16–18 `_debugSource` (exact) or the React 19 `_debugStack` frame of the JSX that rendered the element, walking up past library code. `collectReactNames` unwraps `forwardRef`/`memo`, skips framework internals and minified names, and keeps up to 6.
- `preview-annotation-src/sourceMap.ts` maps a `_debugStack` frame to the original file and line via the dev server's source map (inline or linked, flat or sectioned; Vite, webpack, Turbopack). Without a map it keeps the file only, since the line would point at transformed code.
- When no JSX debug info exists (React 19.0, some SWC setups), `probeSource` calls the nearest components with a hooks dispatcher that throws, and maps the component's stack frame. The source is then `kind: "component"` ("inside `<Card>`"). `early.ts` installs a minimal `__REACT_DEVTOOLS_GLOBAL_HOOK__` before the app loads, so the picker can reach the renderer's dispatcher (an existing DevTools or react-refresh hook is kept).
- React 19 Server Component names from `_debugInfo` join the React chain (Next.js App Router).
- Picking reads `composedPath()`, so clicks inside open shadow roots select the real element; those selectors read `host >>> inner`. Clicking part of an inline SVG selects the `<svg>`; before, SVG clicks selected nothing.
- Styles send about 30 computed properties (box, layout, flex/grid, effects) instead of 5 per element type.
- Selecting an element waits up to 1 s for the source; hovering starts the lookup, so maps are usually cached by the click.
- The context also carries `selectedText`; text and HTML that hit their limits are marked as truncated.
- `@eva/shared/previewAnnotationPrompt` (new) builds the agent prompt and the "Copy for Eva" text from one `formatAnnotationRequest`. The prompt adds Source, Attributes, Selected text, page title and Box.
- `@eva/shared/previewAnnotationContext` is now a Zod schema; the injected script imports only its type, so Zod stays out of the bundle.

## Decisions

- Adapted from Agentation (benjitaylor/agentation). We read React 19 `_debugStack` first (Agentation does not), and run its hooks-dispatcher probe only as a fallback: the probe calls user components with empty props, and gives the component's definition rather than the element's JSX line. We reach the dispatcher through the DevTools hook because an injected script cannot import the app's React.
- Unlike Agentation, stack positions go through the dev server's source map, so lines match the original file.
- `path` stays out of the prompt: the selector is now checked to be unique when it is captured.
- Production builds have no React debug info, so they get no Source line.
