import type { SystemSkillHydration } from "./registry";

export function buildEvaPlanContent(hydration: SystemSkillHydration): string {
  const rootDirectoryLine = hydration.rootDirectory
    ? `\n- App directory: \`/tmp/repo/${hydration.rootDirectory}\`. Plan changes there unless the user says otherwise.`
    : "";

  return `# eva-plan

Write or revise the implementation plan for this chat. Explore first, then publish the plan. Do not implement it in this turn.

## This repo
- Repo: ${hydration.owner}/${hydration.name}
- Base branch: \`${hydration.baseBranch}\`${rootDirectoryLine}

## Step 1 — Start from the current plan
If an earlier turn in this chat wrote a plan, REVISE it. Keep the parts that still hold, and change only what the user's message asks for. Do not rewrite it from scratch unless the user asks for a fresh plan: rewriting loses agreed decisions.

## Step 2 — Explore the codebase
Use Glob, Grep, and Read to find the files the work actually touches. Read them rather than guessing from names. Check how similar features are already built in this repo and follow those conventions in the plan.

## Step 3 — Write the plan
Cover:

- **Goal** — what the user wants, in one or two sentences.
- **Approach** — the design, and why it beats the obvious alternatives.
- **Files to touch** — concrete paths, with what changes in each.
- **Steps** — ordered, each small enough to verify.
- **Risks and open questions** — anything that could break, plus decisions the user still has to make.

Prefer the simplest approach that works. Name assumptions instead of hiding them. Ask the user about anything genuinely ambiguous rather than picking silently.

## Step 4 — Publish and report
- Session: call eva MCP \`update_plan\` with the full plan. It replaces the Plan tab.
- Project session or project coordinator: no Plan tab. Post the plan in chat, or in an Eva doc (\`create_eva_doc\`) when it is long.

Then reply with a short summary of the plan and what changed since the last revision.

## Rules
- Do not edit source files or implement the plan in this turn. Write no plan file in the repo.
- No build, lint, or test runs unless the user asks.
`;
}
