# Two chat reads stop at the message they need

- The first-message preview on a session and the check before a composer suggestion each read up to 30 whole messages to use one. They now stop at the message that decides the answer.
- Results and scan limits are the same. This cuts database reads; it does not make a page visibly faster.
