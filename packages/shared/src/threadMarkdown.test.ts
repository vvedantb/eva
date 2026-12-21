import { describe, expect, test } from "bun:test";
import { parseThreadMarkdown } from "./threadMarkdown";

describe("parseThreadMarkdown", () => {
  test("a coordinator reply keeps its paragraphs, list, bold and links", () => {
    const reply = [
      "I've asked [#424 Care Package Reposting](https://eva.test/evalucom/carepulse-ts/web/projects/14/424) to make this change.",
      "",
      "- **Copies the referral details page:** one `More options` menu.",
      "- **Download stays separate:** see https://github.com/evalucom/carepulse-ts/pull/3822.",
      "",
      "1. Restore the title",
      "2. Keep the filters",
    ].join("\n");
    expect(parseThreadMarkdown(reply)).toEqual([
      {
        kind: "paragraph",
        inline: [
          { kind: "text", text: "I've asked " },
          {
            kind: "link",
            href: "https://eva.test/evalucom/carepulse-ts/web/projects/14/424",
            children: [{ kind: "text", text: "#424 Care Package Reposting" }],
          },
          { kind: "text", text: " to make this change." },
        ],
      },
      {
        kind: "list",
        ordered: false,
        items: [
          [
            { kind: "strong", children: [{ kind: "text", text: "Copies the referral details page:" }] },
            { kind: "text", text: " one " },
            { kind: "code", text: "More options" },
            { kind: "text", text: " menu." },
          ],
          [
            { kind: "strong", children: [{ kind: "text", text: "Download stays separate:" }] },
            { kind: "text", text: " see " },
            {
              kind: "link",
              href: "https://github.com/evalucom/carepulse-ts/pull/3822",
              children: [{ kind: "text", text: "https://github.com/evalucom/carepulse-ts/pull/3822" }],
            },
            { kind: "text", text: "." },
          ],
        ],
      },
      {
        kind: "list",
        ordered: true,
        items: [[{ kind: "text", text: "Restore the title" }], [{ kind: "text", text: "Keep the filters" }]],
      },
    ]);
  });

  test("a link with an unsafe scheme shows as its label only", () => {
    expect(parseThreadMarkdown("[open](javascript:alert(1))")).toEqual([
      { kind: "paragraph", inline: [{ kind: "text", text: "open" }, { kind: "text", text: ")" }] },
    ]);
  });

  test("a code fence keeps its lines as written", () => {
    expect(parseThreadMarkdown("```\n**not bold**\n```")).toEqual([{ kind: "code", text: "**not bold**" }]);
  });
});
