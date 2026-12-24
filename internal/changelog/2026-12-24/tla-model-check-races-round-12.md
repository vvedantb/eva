# One more race found with TLA-ts model checking, round 12

- Forking a session no longer stops its agent when a turn starts at the same moment. The fork is refused, as it is for any running turn (`parkForkSource`).
