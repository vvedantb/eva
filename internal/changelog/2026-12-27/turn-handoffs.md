# Smaller turn handoffs

- Direct and queued turns keep one copy of the prepared prompt until the turn closes. A sandbox can recover a lost reply without starting the turn twice.
- Waiting sandboxes wake when setup finishes. Stop and cancel requests still get through during setup.
