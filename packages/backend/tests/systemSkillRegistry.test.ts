import { describe, expect, it } from "bun:test";
import {
  SYSTEM_SKILLS,
  SYSTEM_SKILL_MARKER,
  SYSTEM_SKILL_NAMES,
  buildStubMarkdown,
  isSystemSkillName,
  listSystemSkills,
  type SystemSkillHydration,
} from "../convex/_systemSkills/registry";
import { parseSkillMarkdown } from "../convex/_repoSkills/skillMarkdown";

const hydration: SystemSkillHydration = {
  owner: "acme",
  name: "web",
  rootDirectory: "apps/site",
  devPort: 4321,
  devCommand: "pnpm run start",
  startupCommands: ["pnpm convex dev"],
  baseBranch: "staging",
};

describe("system skill registry", () => {
  it("keys the record by each definition's own name", () => {
    for (const name of SYSTEM_SKILL_NAMES) {
      expect(SYSTEM_SKILLS[name].name).toBe(name);
    }
  });

  it("recognises only registry names", () => {
    expect(isSystemSkillName("eva-capture")).toBe(true);
    expect(isSystemSkillName("eva-anything-else")).toBe(false);
  });

  it("keeps descriptions on a single frontmatter line", () => {
    for (const definition of listSystemSkills()) {
      expect(definition.description).not.toContain("\n");
      expect(definition.description.length).toBeGreaterThan(0);
    }
  });
});

describe("buildStubMarkdown", () => {
  it("round-trips through the repo skill parser", () => {
    for (const definition of listSystemSkills()) {
      const parsed = parseSkillMarkdown(
        buildStubMarkdown(definition),
        "fallback",
      );
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.skill.title).toBe(definition.name);
      expect(parsed.skill.description).toBe(definition.description);
    }
  });

  it("carries the marker and points at get_skill", () => {
    const stub = buildStubMarkdown(SYSTEM_SKILLS["eva-capture"]);
    expect(stub).toContain(SYSTEM_SKILL_MARKER);
    expect(stub).toContain("get_skill");
    expect(stub).toContain('{"name": "eva-capture"}');
  });
});

describe("eva-capture content", () => {
  const content = SYSTEM_SKILLS["eva-capture"].buildContent(hydration);

  it("hydrates the repo's dev server and app directory", () => {
    expect(content).toContain("acme/web");
    expect(content).toContain("http://localhost:4321");
    expect(content).toContain("/tmp/repo/apps/site");
    expect(content).toContain("pnpm convex dev");
  });

  it("sends deliverables to the folders Eva sweeps", () => {
    expect(content).toContain("/tmp/repo/recordings/");
    expect(content).toContain("/tmp/repo/screenshots/");
    expect(content).toContain("/tmp/checks/");
  });

  it("falls back to port 3000", () => {
    const bare = SYSTEM_SKILLS["eva-capture"].buildContent({
      owner: "acme",
      name: "web",
      baseBranch: "main",
    });
    expect(bare).toContain("http://localhost:3000");
    expect(bare).not.toContain("App directory");
  });
});

describe("eva-ask content", () => {
  it("hydrates the repo", () => {
    const content = SYSTEM_SKILLS["eva-ask"].buildContent(hydration);
    expect(content).toContain("acme/web");
    expect(content).toContain("/tmp/repo/apps/site");
  });
});

describe("eva-audit content", () => {
  it("hydrates the base branch", () => {
    const content = SYSTEM_SKILLS["eva-audit"].buildContent(hydration);
    expect(content).toContain("origin/staging");
  });
});

describe("eva-info content", () => {
  it("links this app's pages, with the app folder of a monorepo", () => {
    const content = SYSTEM_SKILLS["eva-info"].buildContent(hydration);
    expect(content).toContain("](/acme/web/site/settings/skills)");
    expect(content).toContain("](/acme/web/site/automations)");

    const singleApp = SYSTEM_SKILLS["eva-info"].buildContent({
      owner: "acme",
      name: "web",
      baseBranch: "main",
    });
    expect(singleApp).toContain("](/acme/web/settings/skills)");
  });
});
