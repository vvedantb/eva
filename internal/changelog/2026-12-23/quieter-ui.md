# Quieter toasts, badges and labels

## Before
- Most actions showed a success toast, even when the screen already showed the result.
- Automation runs that succeeded carried a "success" badge.
- The Plan badge and the Today standup headings were in capitals.

## After
- An action with a visible result (rename, delete, create, save, schedule) shows no success toast, on web and mobile.
- Failed, running and other runs keep their badge. A successful run has none.
- Those labels use sentence case.

## Decisions
- Errors, Undo, copy confirmations and results you cannot see (an email sent, a bulk change) keep their toast.
- A loading toast now closes when the work ends, instead of turning into a success toast.
- Screen readers still hear "success" on a run.
