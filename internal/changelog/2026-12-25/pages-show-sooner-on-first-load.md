# Pages show sooner on the first load

- The first page you open now appears at once. Before, finished pages stayed invisible for up to 0.3 seconds while they faded in. The fade still plays when you move between pages.
- Signed-out visitors start downloading the page's code earlier.

Measured on a production build in the sandbox (CPU slowed 2x, median of 8 loads): the main content of `/board` appears at about 1.0 s, down from about 1.65 s. The landing page went from 4.78 s to 4.65 s under Perf Kit's slow-network profile.
