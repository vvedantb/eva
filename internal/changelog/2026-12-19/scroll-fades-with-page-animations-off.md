# Scroll fades work with page animations turned off

- With "Disable page animations" on, every list showed a top and left fade at rest, as if already scrolled.
- Cause: that setting forces every animation to 0s, which pinned the scroll-driven fades at full strength.
- Scroll fades are now left out of that rule, so the top and left fades show only after you scroll.
