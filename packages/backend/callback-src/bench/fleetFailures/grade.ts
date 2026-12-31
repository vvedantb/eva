import type { BenchModel } from "../models";
import type { FleetCase, Run } from "./case";
import { judge } from "./judge";

const JUDGE_CONFIG_DIR = "/tmp/eva-fleet-eval/judge-config";

/** Code checks first, then the judge's verdicts. Null when the judge gave none. */
export async function grade(testCase: FleetCase, run: Run, model: BenchModel, claudeBin: string) {
  const judged = await judge(testCase, run, { model, claudeBin, configDir: JUDGE_CONFIG_DIR });
  if (judged === null) return null;
  return {
    checks: [
      ...(testCase.checks ?? []).map((check) => ({ id: check.id, pass: check.test(run), reason: "" })),
      ...judged.verdicts,
    ],
    judgeCostUsd: judged.costUsd,
  };
}
