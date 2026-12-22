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
);

export type AgentJobOwnerId = Infer<typeof agentJobOwnerIdValidator>;

export type AgentJobOwner =
  | { kind: "doc"; id: Id<"docs"> }
  | { kind: "evaluation"; id: Id<"evaluationReports"> }
  | { kind: "automation"; id: Id<"automationRuns"> };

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
  return null;
}

export function agentJobStreamingEntityIds(owner: AgentJobOwner): string[] {
  switch (owner.kind) {
    case "doc":
      return [String(owner.id), prRecapStreamingEntityId(owner.id)];
    case "evaluation":
      return [String(owner.id)];
    case "automation":
      return [automationRunStreamingEntityId(owner.id)];
  }
}
