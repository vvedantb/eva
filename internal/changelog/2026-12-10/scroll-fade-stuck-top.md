# Scroll fade no longer sticks at the top of a list that stopped scrolling

- Lists using the kit `.scroll-fade` / `.scroll-fade-x` masks now fade an edge only while the list overflows and has more to scroll that way.
- Before, scrolling past 1.5rem and then collapsing a section (for example Archived in the project Tasks panel) left a dark band at the top with no scrollbar. Chrome holds a finished scroll-driven animation at its end value when the scroll timeline goes inactive.
- Fix: `apps/web/src/scroll-fade-gate.css` adds a gate animation that never finishes, so it drops to 0 when the list stops overflowing. It fixes every `.scroll-fade` user on web. The phone app has no scroll fade.
- Kit follow-up: `@vvedantb/ui` `tokens/css/scroll-fade.css` needs the same gate; then delete the app file.
