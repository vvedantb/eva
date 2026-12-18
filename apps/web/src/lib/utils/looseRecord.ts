import { z } from "zod";

const looseRecord = z.record(z.string(), z.unknown());

export function asRecord(value: unknown): Record<string, unknown> | null {
  const parsed = looseRecord.safeParse(value);
  return parsed.success ? parsed.data : null;
}
