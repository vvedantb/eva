import { z } from "zod";
import { buildOutputSchema } from "../_agentJobs/outputSchema";
import { parseFirstJsonValue } from "../_shared/llmJson";
import { FINDING_SEVERITIES } from "../_validators/enums";

const findingsReportSchema = z.object({
  summary: z.string(),
  findings: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      severity: z.enum(FINDING_SEVERITIES),
      filePaths: z.array(z.string()).optional(),
      suggestedFix: z.string().optional(),
    }),
  ),
});

export const FINDINGS_OUTPUT_SCHEMA = buildOutputSchema(findingsReportSchema);

export type ParsedFinding = z.infer<
  typeof findingsReportSchema
>["findings"][number] & { id: string };

export function parseFindingsReport(
  resultText: string,
): { resultSummary: string; findings: ParsedFinding[] } | null {
  const report = parseFirstJsonValue(resultText, findingsReportSchema);
  if (!report) return null;
  const list = report.findings.map(
    (finding) =>
      `- ${finding.title} (${finding.severity}): ${finding.description}`,
  );
  return {
    resultSummary: [report.summary, list.join("\n")]
      .filter((part) => part !== "")
      .join("\n\n"),
    findings: report.findings.map((finding, index) => ({
      id: `finding-${index}`,
      ...finding,
    })),
  };
}
