# The chat composer is liquid glass: ui and native-ui 1.0.3

## Before
- The composer had a flat grey fill and a thin grey outline.

## After
- The composer on web and phone uses the glass of the segmented tab pill: see-through fill, bright rim, top sheen and depth shadow.
- The web reply composer uses the same glass.

## Decisions
- The look lives in the kits (`chatInputContainerClass` on web, `useGlassLens` on phone), so every V app gets it.
