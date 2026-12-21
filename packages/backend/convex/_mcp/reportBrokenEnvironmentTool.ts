import { toolJsonResult } from "@vvedantb/server";
import { z } from "zod";
import { defineTool, type EvaTool } from "../mcp/registry";

/**
 * For runs nobody watches (automations, evaluations): the agent has no user to
 * tell, so a broken environment would otherwise show only as a weak result.
 */
export function reportBrokenEnvironmentTool(
  report: (problem: string) => Promise<void>,
): EvaTool {
  return defineTool({
    name: "report_broken_environment",
    description:
      "Report that the task or its environment is broken, so a person can fix it: a missing tool, a failed install, a missing credential or an impossible instruction. Name what is broken and what you tried. Never include a secret value or file contents. Nobody answers during the run, so continue with what still works.",
    mutating: true,
    input: { problem: z.string().min(1).max(500) },
    handler: async ({ problem }) => {
      await report(problem);
      return toolJsonResult({
        message: "Report received. Nobody will answer during this run.",
      });
    },
  });
}
