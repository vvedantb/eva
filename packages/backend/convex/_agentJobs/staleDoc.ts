import type { Doc } from "../_generated/dataModel";

type StaleDocFields = Pick<Doc<"docs">, "prRecapStatus">;

type StaleDocPatch = {
  activeWorkflowId: undefined;
  prRecapStatus?: "error";
  prRecapError?: string;
  updatedAt?: number;
};

export function buildStaleDocPatch(
  doc: StaleDocFields,
  now: number,
): StaleDocPatch {
  const patch: StaleDocPatch = { activeWorkflowId: undefined };

  if (doc.prRecapStatus === "pending") {
    patch.prRecapStatus = "error";
    patch.prRecapError = "Recap generation timed out";
    patch.updatedAt = now;
  }

  return patch;
}
