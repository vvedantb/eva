# The composer beam stays on the border

## Before
- While Eva worked, the beam's colours also showed through the glass composer's background.

## After
- The beam draws only the 1px ring around the composer, and around every other surface that uses it.

## Decisions
- The mask is on `.beam` in `globals.css`, so the beam no longer needs an opaque surface on top of it.
