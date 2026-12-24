import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import {
  automationRunStreamingEntityId,
  prRecapStreamingEntityId,
} from "../_chat/agentStreamIds";

export const agentJobOwnerIdValidator = v.union(
  v.id("docs"),
  v.id("evaluationReports"),
  v.id("automationRuns"),
  v.id("prReviews"),
);

export type AgentJobOwnerId = Infer<typeof agentJobOwnerIdValidator>;

export type AgentJobOwner =
  | { kind: "doc"; id: Id<"docs"> }
  | { kind: "evaluation"; id: Id<"evaluationReports"> }
  | { kind: "automation"; id: Id<"automationRuns"> }
  | { kind: "prReview"; id: Id<"prReviews"> };

export function agentJobOwner(
  db: DatabaseReader,
  entityId: string,
): AgentJobOwner | null {
  const docId = db.normalizeId("docs", entityId);
  if (docId) return { kind: "doc", id: docId };
  const reportId = db.normalizeId("evaluationReports", entityId);
  if (reportId) return { kind: "evaluation", id: reportId };
  const runId = db.normalizeId("automationRuns", entityId);
  if (runId) return { kind: "automation", id: runId };
  const reviewId = db.normalizeId("prReviews", entityId);
  if (reviewId) return { kind: "prReview", id: reviewId };
  return null;
}

export function agentJobStreamingEntityIds(owner: AgentJobOwner): string[] {
  switch (owner.kind) {
    case "doc":
      return [String(owner.id), prRecapStreamingEntityId(owner.id)];
    case "evaluation":
    case "prReview":
      return [String(owner.id)];
    case "automation":
      return [automationRunStreamingEntityId(owner.id)];
  }
}
