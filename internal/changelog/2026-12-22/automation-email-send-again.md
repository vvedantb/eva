# Send a failed automation email again

## Before
- An automation email that failed, or missed some people, could not be sent again.

## After
- The run's email line has a "Send again" button on web and phone when Eva knows who was missed.
- It sends only to those people, and skips anyone who has since turned the emails off.

## Decisions
- Each attempt has a number, so the 15-minute timeout of one attempt cannot end a later one.
- An attempt that timed out has no button: nobody knows who got the email, and sending again could reach people twice.
- The toast after Send says "Sending email", because delivery finishes later.
