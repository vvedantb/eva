# The computer's status in its chats, and a clearer Computers page

## Before

- A chat showed only in hover cards and Properties that its computer was offline. A message sent then gave the red notice "Eva couldn't wake up".
- The Computers page listed the prepared repos in one long line, and always showed the connector's version and "Last seen".
- A waiting message could stay stuck: in a second chat tab, after a break shorter than 70 seconds, or on a computer with 50 or more newer closed chats. An awake chat tried to run a message on a computer that was already offline, also a message that waited for a turn to end.
- After a stop or a start, only the first chat tab looked for waiting messages, in the cloud too.

## After

- A chat on a computer shows the computer's name with a status dot at the top. It opens the Computers page. Chats in the cloud do not change.
- While the computer is offline, a line above the message box says so, and that new messages wait. It replaces the red notice and the "Failed to start sandbox" row.
- The Computers page has bars for CPU and RAM, and one row for each prepared app. The connector's version shows only while its update waits or after it failed.
- A message for an offline computer waits in each of these cases and runs when the computer is back.
- After a stop or a start, each chat tab runs its waiting messages.
- The phone app has the same changes.

## Decisions

- A start that fails because the computer is away looks once more after 70 seconds. A longer break counts as offline, and then the computer's next heartbeat starts the chat. While another tab of the chat works, a waiting message looks again every 70 seconds.
- Eva knows that a computer is away 70 seconds after its last heartbeat. A message sent to an awake chat before that can still end with an error.
