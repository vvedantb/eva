type PrRecapStatus = "pending" | "ready" | "error";

type RecapWalkthroughFields = {
  recapWalkthrough?: ReadonlyArray<object>;
  html?: string;
};

export const INCOMPLETE_PR_RECAP_ERROR =
  "We couldn't generate a complete recap. Generate again to retry.";

export const INCOMPLETE_PR_RECAP_MESSAGE =
  "The walkthrough wasn't saved. Generate again to retry.";

export function hasStoredRecap(doc: RecapWalkthroughFields): boolean {
  if (doc.recapWalkthrough !== undefined && doc.recapWalkthrough.length > 0) {
    return true;
  }
  return doc.html !== undefined && doc.html.trim() !== "";
}

export function isIncompleteReadyRecap(
  doc: RecapWalkthroughFields & { prRecapStatus?: PrRecapStatus },
): boolean {
  return doc.prRecapStatus === "ready" && !hasStoredRecap(doc);
}

export function isViewableRecap(
  doc: RecapWalkthroughFields & { prRecapStatus?: PrRecapStatus },
): boolean {
  return doc.prRecapStatus === "ready" && hasStoredRecap(doc);
}

export function resolvePrRecapWrite(
  input: RecapWalkthroughFields & {
    prRecapStatus: PrRecapStatus;
    prRecapError: string | undefined;
  },
): { prRecapStatus: PrRecapStatus; prRecapError: string | undefined } {
  if (input.prRecapStatus === "ready") {
    return hasStoredRecap(input)
      ? { prRecapStatus: "ready", prRecapError: undefined }
      : {
          prRecapStatus: "error",
          prRecapError: input.prRecapError ?? INCOMPLETE_PR_RECAP_ERROR,
        };
  }
  return {
    prRecapStatus: input.prRecapStatus,
    prRecapError: input.prRecapError,
  };
}
