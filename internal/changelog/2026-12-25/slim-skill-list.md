# The / menu loads its skills once, not on every chat

## Before
- Every message box followed the full skill list of the repo, with fields and unavailable skills the menu never shows. For the largest repo this was 89 KB. The phone loaded it again on each chat opened. The web app loaded it again after a minute without a message box, or after a few quick chat switches. The daily skill sync sent it again to every open chat.

## After
- Web and phone follow a smaller list (`repoSkills.listForPicker`: available skills, four fields). The first message box in a repo keeps it live until the page closes, so later chats load nothing.
- A newly synced skill still appears at once. A sync that changes no skill sends nothing.

## Decisions
- Descriptions stay whole, because the menu search matches all of the text. A cut at 120 characters would change the results for 899 of the 1,272 words in the largest repo.
- The list stays live rather than using `pointInTimeQuery`. That was built and measured first: on the web a message box that stayed open never saw a new skill, and slow visits loaded the list again each time.
