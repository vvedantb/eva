export const GENERATE_DOCS_PROMPT = `## Goal

Keep technical documentation current and useful as the codebase evolves.

## What to document

- Recently changed subsystems with weak docs.
- Public interfaces, workflows, and operational runbooks.
- Setup, troubleshooting, and common pitfalls for developers.

## Documentation standards

- Explain intent, architecture, and usage.
- Include concrete examples and constraints.
- Keep docs concise and structured for scanning.
- Align with existing docs style and location.

## Guardrails

- Do not fabricate behavior; verify against source code.
- Prefer updating existing docs over creating redundant pages.
- Keep the change documentation-only.
- If the docs are already current, make no commit and say so in your summary.

## Output

In your summary, cover:
- Docs added/updated
- Which parts of the product they cover
- Key knowledge gaps addressed`;
