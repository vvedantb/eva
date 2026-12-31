import { describe, it, expect } from "bun:test";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import {
  CHANGELOG_AUTOMATION_TITLE,
  changelogDisplayMarkdown,
  parseChangelog,
  tallyChangelogFeedback,
} from "../convex/_changelog/entry";
import { buildChangelogEmailHtml } from "../convex/emailTemplates";

const structured = {
  items: [
    { category: "fixes", title: "Stopped sandboxes stay stopped", summary: "A stopped sandbox no longer restarts." },
    { category: "new", title: "Sandbox status page", summary: "See every awake sandbox.", path: "/settings/sandboxes" },
    { category: "new", title: "Agent <memory>", summary: "Agents remember facts.", highlight: true },
  ],
};

it("pages the oldest matching automation within budget and keeps feedback private", async () => {
  const t = convexTest({ schema, modules, transactionLimits: { bytesRead: 6500 } });
  await t.run(async ({ db }) => {
    const createdBy = await db.insert("users", { clerkId: "publisher" });
    await db.insert("users", { clerkId: "reader" });
    const repoId = await db.insert("githubRepos", { owner: "test", name: "app", installationId: 1, connectedBy: createdBy });
    const base = {
      repoId, createdBy, title: CHANGELOG_AUTOMATION_TITLE, description: "Weekly", cronSchedule: "",
      enabled: true, sendEmail: false, createdAt: 0, updatedAt: 0,
    };
    await db.insert("automations", { ...base, title: "Unrelated", description: "x".repeat(20_000) });
    const automationId = await db.insert("automations", base);
    await db.insert("automations", base);
    for (let i = 1; i <= 7; i++) {
      await db.insert("automationRuns", {
        repoId, automationId, status: "success", acknowledged: false,
        startedAt: i, finishedAt: i, resultSummary: JSON.stringify(structured),
      });
    }
  });
  const read = (subject: string, cursor: string | null = null) =>
    t.withIdentity({ subject }).query(api.changelog.listChangelog, { paginationOpts: { numItems: 5, cursor } });
  const first = await read("reader");
  expect(first.page.map(row => row.publishedAt)).toEqual([7, 6, 5, 4, 3]);
  expect(first.page.every(row => !row.feedback)).toBe(true);
  const older = await read("reader", first.continueCursor);
  expect(older.page.map(row => row.publishedAt)).toEqual([2, 1]);
  expect(older.isDone).toBe(true);
  expect((await read("publisher")).page[0]?.feedback).toBeDefined();
  expect((await t.withIdentity({ subject: "reader" }).query(api.changelog.getLatestChangelog, {}))?.publishedAt).toBe(7);
});

describe("parseChangelog", () => {
  it("accepts raw and ```json-fenced JSON", () => {
    const json = JSON.stringify(structured);
    expect(parseChangelog(json)?.items).toHaveLength(3);
    expect(parseChangelog("```json\n" + json + "\n```")?.items).toHaveLength(3);
  });

  it("returns null for legacy markdown and invalid shapes, so readers fall back", () => {
    expect(parseChangelog("✨ New Features\n- Something")).toBeNull();
    expect(parseChangelog("No updates this week.")).toBeNull();
    expect(parseChangelog('{"items":[]}')).toBeNull();
    expect(parseChangelog('{"items":[{"category":"new","title":"x","summary":"y","path":"https://evil.example"}]}')).toBeNull();
  });
});

describe("changelog display", () => {
  it("passes legacy markdown through and converts structured runs", () => {
    expect(changelogDisplayMarkdown("- legacy")).toBe("- legacy");
    expect(changelogDisplayMarkdown(JSON.stringify(structured))).toBe(
      "✨ New Features\n- **Sandbox status page**: See every awake sandbox. [Try it](/settings/sandboxes)\n- **Agent <memory>**: Agents remember facts.\n\n🐛 Bug Fixes\n- **Stopped sandboxes stay stopped**: A stopped sandbox no longer restarts.",
    );
  });

});

describe("buildChangelogEmailHtml", () => {
  const changelog = parseChangelog(JSON.stringify(structured));
  if (!changelog) throw new Error("fixture must parse");
  const html = buildChangelogEmailHtml({
    appUrl: "https://app.example.com/",
    changelog,
    publishedAt: Date.UTC(2026, 9, 19, 3),
    video: undefined,
    feedbackUrl: (f) =>
      `https://site.example/vote?vote=${f.vote}${"itemIndex" in f ? `&item=${f.itemIndex}` : ""}`,
  });

  it("labels the week the changelog covers", () => {
    expect(html).toContain("Week 42 · 12–18 Oct 2026");
  });

  it("shows the highlighted item once, as the top pick, outside the sections", () => {
    expect(html).toContain("Top pick");
    expect(html.match(/Agent &lt;memory&gt;/g)).toHaveLength(1);
    expect(html).toContain("✨ New Features");
    expect(html).toContain("🐛 Bug Fixes");
    expect(html).not.toContain("Improvements");
  });

  it("puts item votes on the top pick only, plus one whole-email rating", () => {
    expect(html.match(/vote=up/g)).toHaveLength(1);
    expect(html).toContain("vote=up&amp;item=2");
    for (const rating of ["love", "ok", "meh"]) {
      expect(html.match(new RegExp(`vote=${rating}"`, "g"))).toHaveLength(1);
    }
  });

  it("links Try it into the app", () => {
    expect(html).toContain('href="https://app.example.com/settings/sandboxes"');
  });
});

describe("tallyChangelogFeedback", () => {
  it("counts top-pick votes and email ratings, ignoring votes on other items", () => {
    const changelog = parseChangelog(JSON.stringify(structured));
    if (!changelog) throw new Error("fixture must parse");
    expect(
      tallyChangelogFeedback(changelog, [
        { itemIndex: 2, vote: "up" },
        { itemIndex: 2, vote: "up" },
        { itemIndex: 2, vote: "down" },
        { itemIndex: 0, vote: "up" },
        { vote: "love" },
        { vote: "meh" },
      ]),
    ).toEqual({
      topPick: { title: "Agent <memory>", up: 2, down: 1 },
      email: { love: 1, ok: 0, meh: 1 },
    });
  });
});
