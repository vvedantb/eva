# pstack attribution

Source: https://github.com/cursor/plugins (directory `pstack/`)
Commit: c6a1d764ee9eb0308ee099e17c04e566c76128b9
Licence: MIT, Copyright (c) 2026 Lauren Tan. See `LICENSE` in this directory.

All files here are unmodified copies of upstream.

## Included

Agent:

- agents/poteto-agent.md

Skills (skills/<name>):

- poteto-mode
- swarm
- create-verification-skill
- maintain-verification-skill
- blast-radius
- interrogate
- arena
- architect
- why
- unslop
- no-prose
- show-me-your-work
- principle-attack-the-premise
- principle-boundary-discipline
- principle-build-the-lever
- principle-encode-lessons-in-structure
- principle-exhaust-the-design-space
- principle-experience-first
- principle-explain-the-number
- principle-foundational-thinking
- principle-guard-the-context-window
- principle-migrate-callers-then-delete-legacy-apis
- principle-minimize-reader-load
- principle-never-block-on-the-human
- principle-outcome-oriented-execution
- principle-redesign-from-first-principles
- principle-separate-before-serializing-shared-state
- principle-subtract-before-you-add
- principle-test-behavior-not-implementation
- principle-type-system-discipline

## Left out

- Upstream skills not listed above (for example automate-me, bro, ketchup, tdd, teach, statechart, setup-pstack).
- Upstream correct, no-comments, how and comment-sicko. Eva keeps its own versions.

## Preserved locally

Eva keeps its adapted copies of these skills. They are not vendored:

- principle-fix-root-causes
- principle-laziness-protocol
- principle-make-operations-idempotent
- principle-model-the-domain
- principle-prove-it-works
- principle-sequence-verifiable-units
- correct
- no-comments
- how
- .claude/agents/comment-sicko.md

## Links

Each vendored skill has relative symlinks at `.claude/skills/<name>` and `.cursor/skills/<name>`. The agent is linked at `.claude/agents/poteto-agent.md` and `.cursor/agents/poteto-agent.md`. Nothing is added to `.agents/skills/`.
