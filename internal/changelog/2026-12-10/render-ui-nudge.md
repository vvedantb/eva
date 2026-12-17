# Agents show comparisons with render_ui

- `CHAT_UI_INSTRUCTION` now tells the agent to use `render_ui` instead of a markdown table or list for comparisons, sets of numbers, checklists and closed questions, and to keep its text to one or two lines. The tools are no longer marked "optional".
- Test (Sonnet, tool search on): a plan comparison used `render_ui` in 2 of 2 runs, against 0 of 2 before. A plain explanation still used no panel.
