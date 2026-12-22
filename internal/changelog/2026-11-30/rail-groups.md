# Rail groups: catch up, work, insight

- Top group: Home, Inbox, Today (what needs you and what happened). Middle: Projects, Sessions, Quick Tasks (work), then Documents, Reviews, Testing Arena, Stats (insight). Tools stay at the bottom.
- Each rail tile in `RAIL_SECTION_TILES` has a `group`; `RepoRail` renders one `Sidebar.RailGroup` per group, so the groups read as separate blocks without a divider line. Sessions keeps its own tile (live count, peek, nav mode) and sits after Projects.
