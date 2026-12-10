# Proposed plan cards are gone

- The `proposedPlans` table, `convex/proposedPlans.ts`, the `mark_plan_implemented` MCP tool and the `sourceProposedPlanId` arg of `chats.send` are deleted. Nothing wrote the table since Eva stopped using SDK plan mode, and prod had 0 rows.
- The web chat and the phone chat no longer render a plan card after a message. The phone had no other plan view, so it shows no plan now.
- The web Plan tab still shows the session plan (`planContent`) with the same actions. Its card is now `SessionPlanCard`, and its helpers moved from `@eva/shared/proposedPlan` to `@eva/shared/sessionPlan`.
