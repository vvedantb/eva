# Shorter, more human replies in threads and preview comments

## Before

- In project 14 of carepulse-ts, Eva's 19 replies on preview comments ran 100 to 1,000 characters, and most were over 350.
- Replies opened with "Acting on: … (agreed by Zuzanna).", @mentioned the asker by full name, said "I have not changed any code myself", listed planned visual details and promised screenshots or commits later.
- The coordinator's "one or two short lines" rule lost to the thread prompt's "Acting on" line and to the shared "visual-change report is always in full" rule.

## After

- `SHORT_REPLY_RULE` in `@eva/shared/threadPrompt` holds one rule: one or two short sentences, outcome first, and no restated ask, no "what I did not do", no promises to report back and no @mention of the asker.
- `threadPrompt` ends with that rule. The "Acting on:" line is gone: when Eva acts, it says what it is doing and whose call it follows in the same sentence.
- `COORDINATOR_RULES` uses the same rule. It now also wins over the visual-change report, because the coordinator changes no code.

## Decisions

- One shared constant, so session threads, coordinator threads and coordinator preview comment answers keep the same style.
