# Reload after a deploy no longer gets stuck on a blank page

- After a deploy, Eva could show "Eva was updated" and then a blank gray page on Reload. The browser had cached a missing file. Reload now fetches that file again first, so the new version loads.
