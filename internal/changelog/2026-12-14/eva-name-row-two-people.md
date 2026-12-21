# Eva name row only with two or more people

- The Eva icon and "Eva" above a coordinator bubble show only when more than one person has posted in the chat, on web and phone. With one person, the bubble stands alone.
- `hasMultiplePeople` in `@eva/shared` counts human senders. Eva, Manager Ave, tasks and system lines do not count. Manager Ave has no name row, so it did not change.
