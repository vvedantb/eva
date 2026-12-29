# Tiptap, Streamdown and Mermaid bumps

## Before

- All `@tiptap/*` packages in the web app and backend were `^3.20.1`.
- streamdown was `^2.5.0`.
- `@streamdown/mermaid` resolved to 1.0.2 through `@vvedantb/ui`.
- dompurify and mermaid had no override.

## After

- All `@tiptap/*` packages are `^3.35.3`.
- streamdown is `^2.8.3`.
- An override pins `@streamdown/mermaid` to 1.0.6. `@streamdown/code` stays on 2.x.
- New overrides pin dompurify 3.5.1 and mermaid 11.17.2.
- `@convex-dev/prosemirror-sync` is `^0.3.0` (was `^0.2.1`) in the web app and backend. Tiptap removed the `@tiptap/pm/collab` export, which 0.2.3 imports, so the web build failed. 0.3.0 uses the standalone `prosemirror-collab` package.
