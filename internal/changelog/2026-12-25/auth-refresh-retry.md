# The app survives a dropped connection when its sign-in token is due

- If the network was down when the Convex token was due for its refresh, the app went blank and stayed blank until a reload. Now the page stays up and the token request is tried again, with growing gaps and as soon as the browser is back online.
- Only a network failure is tried again. An answer from Clerk, such as an ended session, still ends access. So do a sign-out, a user switch and a session that expires during the wait.
- The phone app uses the same code.
