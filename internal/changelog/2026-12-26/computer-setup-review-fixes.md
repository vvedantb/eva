# Two fixes for the Add computer window

## Before

- Whoever closed the window while Eva still made the command never saw that command. The new computer stayed in the list, with no way to link it.
- On a Mac without Docker, the command waits until the person has installed Docker Desktop. After 20 minutes Eva said "Set-up stopped", although the command still ran.

## After

- The window with the command always opens, on web and phone.
- The Mac command tells Eva that it still waits, so the page keeps showing "Installing Docker".
