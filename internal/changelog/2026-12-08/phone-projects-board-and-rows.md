# Phone Projects: Board view and Sessions-sized rows

- The Projects tab has a Board view, picked under "View" in the header options sheet (List or Board, saved per device). It copies the web kanban: a column per shown stage with the web status badge, and a card per project with the stage stripe, app (when more than one app), title, status mark, unread dot, a two-line description and age. Timeline is not on the phone yet.
- In Board view the options sheet hides "Group by" and "Sort apps", which only apply to the list.
- Project list rows now use the Sessions row shell (`LIST_ROW_CLASS`): 56 high, 12 gap, 16 inset. They were 44 high with an 8 gap.
