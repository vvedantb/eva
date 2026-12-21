# Agents learn when their branch failed to publish

- When the last turn's publish failed, the next turn's prompt starts with the error, so the agent fixes the checkout first.
- Before, the alert showed only to the user, and an agent worked through 11 failed turns unaware (carepulse-ts project 12).
