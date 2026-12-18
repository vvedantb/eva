import { LlmJson } from "@solvers-hub/llm-json";
import type { z } from "zod";

export const llmJson = new LlmJson({ attemptCorrection: true });

export function parseFirstJsonValue<T>(
  text: string,
  schema: z.ZodType<T>,
): T | undefined {
  const { json } = llmJson.extract(text);
  if (json.length === 0) return undefined;
  const parsed = schema.safeParse(json[0]);
  return parsed.success ? parsed.data : undefined;
}
