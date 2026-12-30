# Smaller presence reads and fewer empty claims

## Before
- Older clients could still join the retired global room. Sandbox beacons subscribed to member lists that no screen used.
- Warm daemons sent an empty claim every five seconds during a turn and every fifteen seconds while idle, even with a live subscription.

## After
- Retired room heartbeats return no tokens and touch no database rows. Sandbox beacons get a disconnect token and stay visible to the idle sweep.
- A quiet, connected daemon waits for the next signal. Unconfirmed claims reuse their ID, even after the server reports a quiet chat.
- Presence and claim calls reuse the current Clerk binding from the inbox scope, falling back to the user record during a refresh.

## Research
- In a 25-minute production sample, 225 presence lists read 687,378 bytes. The global room was the only room with 22 members in the sampled data.
- A 45-minute idle simulation made zero periodic claims. A matched read of 64 chats saved about 3% on identity and chat lookups.

## Decisions
- Keep polling when the socket disconnects, the token expires, or the subscription has no answer. Steering acknowledgements and pending work always pass through.
