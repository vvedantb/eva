import { v, type Infer } from "convex/values";
import { upsertBlockAboveFooter } from "./_github/prBodyBlocks";

type PrSection = { heading: string; content: string };

/** Builds the Task section used in task PR bodies.
 * Shared between the workflow's auto PR step and the manual Create PR action
 * so both produce identical output. */
export function buildTaskPrSections(
  taskDescription: string | undefined,
): PrSection[] {
  return [{ heading: "Task", content: taskDescription ?? "No description" }];
}

/** Builds the Project / Tasks sections used in project PR bodies. Listed
 * tasks are those that have at least one successful run on the project
 * branch — i.e. tasks that have actually contributed commits. */
export function buildProjectPrSections(
  projectTitle: string,
  projectDescription: string | undefined,
  completedTasks: Array<{ title: string; description: string | undefined }>,
): PrSection[] {
  const sections: PrSection[] = [
    {
      heading: "Project",
      content: projectDescription
        ? `**${projectTitle}**\n\n${projectDescription}`
        : `**${projectTitle}**`,
    },
  ];

  if (completedTasks.length > 0) {
    const lines = completedTasks.map((t, i) =>
      t.description
        ? `${i + 1}. **${t.title}** — ${t.description}`
        : `${i + 1}. **${t.title}**`,
    );
    sections.push({
      heading: "Completed Tasks",
      content: lines.join("\n"),
    });
  }

  return sections;
}

export function buildPrBody(sections: PrSection[], evaUrl?: string): string {
  const parts: string[] = [];
  for (const section of sections) {
    parts.push(`## ${section.heading}`);
    parts.push(section.content);
    parts.push("");
  }
  parts.push("---");
  if (evaUrl) {
    parts.push(`[View in Eva](${evaUrl}) | *Created by Eva*`);
  } else {
    parts.push("*Created by Eva*");
  }
  return parts.join("\n");
}

export const siblingPrValidator = v.object({
  label: v.string(),
  url: v.string(),
});
export type SiblingPr = Infer<typeof siblingPrValidator>;

export const RELATED_PRS_START = "<!-- eva-related-prs -->";
export const RELATED_PRS_END = "<!-- /eva-related-prs -->";

/**
 * Inserts or replaces a multi-repo task's "Related pull requests" block (its
 * linked repos' PRs) above the Eva footer. The block is marked, so a later
 * patch replaces it and the description rewrite leaves it alone. No siblings
 * removes the block, so a single-repo task's body is unchanged.
 */
export function upsertRelatedPrsBlock(
  body: string,
  siblingPrs: readonly SiblingPr[],
): string {
  const content =
    siblingPrs.length === 0
      ? ""
      : [
          "## Related pull requests",
          ...siblingPrs.map((pr) => `- [${pr.label}](${pr.url})`),
        ].join("\n");
  return upsertBlockAboveFooter(
    body,
    RELATED_PRS_START,
    RELATED_PRS_END,
    content,
  );
}

export function appendRelatedPrsSection(
  body: string,
  siblingPrs: SiblingPr[],
): string {
  if (siblingPrs.length === 0) return body;
  const lines = siblingPrs.map((pr) => `- [${pr.label}](${pr.url})`);
  return `${body}\n\n## Related PRs\n${lines.join("\n")}`;
}
