# The preview Console connects when you open it

- Before: the Console's terminal connected as soon as the sandbox panel loaded, even with the Console closed. Each connect counted as activity and kept the sandbox awake for longer.
- After: it connects the first time you open the Console, and stays connected when you close it. A Console you left open still connects at once.
- An automatic reconnect no longer counts as activity. Opening a terminal, or pressing Retry, still does.
- The first open now shows the connection wait. Reading a chat with the panel closed no longer keeps its sandbox awake by accident.
- Decision: the dev server does not depend on this. The backend starts it.
