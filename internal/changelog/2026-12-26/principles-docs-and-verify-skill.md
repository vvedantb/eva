# Principles docs and verify skill

## Before

- `CLAUDE.md` Domain docs did not point to product, design or security docs, or to a verify skill.

## After

- `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/SECURITY.md` guide product, design and security decisions.
- `.claude/skills/verify/` holds the verify skill and a first feature map. `.cursor/skills/verify` is a symlink to it.
- `CLAUDE.md` Domain docs points to the three docs and the verify skill.

## Decisions

- `docs/SECURITY.md` covers security architecture. The root `SECURITY.md` remains the place for vulnerability reporting.
