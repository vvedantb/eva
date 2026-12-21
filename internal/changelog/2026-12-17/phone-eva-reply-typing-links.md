# Phone: Eva replies, typing indicator and links match web

- Eva's reply bubble in a project chat fits its text, as the web `w-fit`. A reply with a list, table or code block keeps the full row width (`markdownFillsRow`), because the phone draws those with `flex: 1`.
- While Eva works, the phone shows the compact typing bubble on its own. It was nested inside a full-width Eva bubble, which looked like a large empty grey box. The thread screen does the same.
- GitHub links in chat markdown show the GitHub mark before the text, as the web. Doc and task links use the web link style (weight 500, underline at 30%). The "View conversation" sheet now uses the same link renderer.
- The Eva name row still shows only when two or more people have posted, as the web.
