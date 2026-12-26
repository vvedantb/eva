# Landing hero silk now moves

## Before

- The hero backdrop was a still SVG.

## After

- With WebGPU, an animated silk shader fades in over the SVG and catches the cursor. Without it, the SVG stays.

## Decisions

- `vgpu` loads only by dynamic import after mount, so the entry chunk does not carry it.
- No reduced-motion gate. Rendering pauses in a hidden tab.
