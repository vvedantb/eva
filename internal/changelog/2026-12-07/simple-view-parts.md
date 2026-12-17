# Simple view splits into eight parts under one master switch

- Settings → Experimental → Appearance: "Simple view" is now a master switch. Eight part switches sit indented under it, title only: Hide sandbox controls, Fewer sandbox tabs, Simple model picker, Hide usage and context, Hide PR and git details, Simpler chat activity, Hide background chips, Simpler navigation.
- The master is on when every part is on. When only some are on, it shows "Mixed" with the switch off; a tap turns every part on. `auth.setSimpleView` writes all eight in one mutation.
- The model lives in `@eva/shared/simpleView` (part → flag key, titles, `simpleViewState`, `simpleViewFlagsPatch`). Web and phone read a part only through `useSimpleViewPart(part)` in `@eva/shared/experimentalFlags`; the backend spotlight uses `isSimpleViewPartOn`.
- `showsSandboxStatusDot` takes `hideSandboxControls`, and `sessionMenuActions` takes `hideGit`. The web `useSimpleView.ts` is now `simpleViewHidden.ts` and holds only the hidden tab and page rules.
- Migration `dataMigrations:splitSimpleViewFlag` turns every part on for users with `simpleView: true` and deletes the key. Users without the key are skipped, so a second run does nothing. Run it after the Convex deploy: `npx convex run dataMigrations:run '{fn: "dataMigrations:splitSimpleViewFlag"}'`.
- The stored `experimentalFlags.simpleView` field stays optional until that migration has run in prod, because a deploy that drops it while rows still hold it fails schema validation. A follow-up removes it with a `schema-narrowing-ok: splitSimpleViewFlag` marker.
