import { z } from "zod";

/** The Claude CLI exits at launch when a schema has Zod's `$schema` key. */
export function buildOutputSchema(schema: z.ZodType): string {
  const { $schema: _dialect, ...outputSchema } = z.toJSONSchema(schema);
  return JSON.stringify(outputSchema);
}
