# Slide decks moved to home

- The four decks (Intro to Eva, Friday session, Annual CDM, Bee) now live in `vvedantb/personal` at `home.vedantb.com/slides/<id>`. Eva deletes `routes/slides`, the deck engine in `routes/_components/deck` and the deck CSS in `globals.css`.
- `vercel.json` sends `/slides` and `/slides/*` to home with a permanent redirect, so old links keep working.
- Removed code that only the decks used: the `ModelTraitsMenu` component and the `AI_MODEL_OPTIONS` and `buildAutomationEmailHtml` exports from `@eva/backend`.
- The `presentations` Convex functions and `presentationSessions` table stay for now. Removing them needs a schema change and a prod deploy.
