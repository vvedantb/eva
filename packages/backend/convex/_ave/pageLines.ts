import type { Infer } from "convex/values";
import type { avePageContextValidator } from "../_validators/tableFields";

/** The lines that tell Ave which Eva page the user sent a message from. */
export function avePageLines(
  page: Infer<typeof avePageContextValidator>,
): string {
  const title = page.title.trim() === "" ? "" : ` — "${page.title}"`;
  const lines = [
    `[User was on Eva page ${page.path}${title} · time zone ${page.timeZone}]`,
  ];
  if (page.entity !== undefined) {
    const status =
      page.entity.status === undefined ? "" : ` (${page.entity.status})`;
    lines.push(
      `[That page shows the ${page.entity.kind} "${page.entity.title}"${status}]`,
    );
  }
  if (page.selection !== undefined) {
    const quoted = page.selection
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    lines.push(`[User had selected this text on the page:]\n${quoted}`);
  }
  return lines.join("\n");
}
