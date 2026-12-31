# Look up the MCP caller without the Node action

## Before
- Most MCP tool calls found the caller's user through a Node action that ran one indexed query.
- In 48 hours, 132 of 1,724 lookups (7.7%) took over a second, most likely Node cold starts. Agents waited on them.

## After
- The tool runs the query itself. The Node action runs only when no user exists yet, to create one.

## Decisions
- The action is unchanged and still checks for the user again before it creates one.
- Token checks are unchanged.
