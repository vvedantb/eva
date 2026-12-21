# Chat: time after Eva's name, and on the phone

- Eva's non-plain-text replies in project chats (`EvaReplyFrame`) now show "Eva · time", as teammates and plain-text replies already did.
- Sender rows under "View message" (`SenderRow`) use the same " · clock time" (`SenderTime`) instead of a relative time.
- Phone parity: `TeammateName` and `SenderRow` in `TeammateTurn.tsx` show " · clock time" in the main chat and in reply threads. The phone's reply thread already uses a native back header, so it needed no change.
