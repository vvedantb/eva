import { expect, test } from "bun:test";
import fc from "fast-check";
import { bindSupabaseProject, supabaseProjects } from "../../convex/mcp/supabase";

const refArb = fc.stringMatching(/^[a-z0-9]{3,12}$/);
const labelArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9-]{0,8}$/);

const projectsArb = fc.uniqueArray(
  fc.record({ ref: refArb, label: fc.option(labelArb, { nil: null }) }),
  { selector: (project) => project.ref, maxLength: 4 },
);

test("edd995529: a bound Supabase call always targets one of the repo's own projects", () => {
  fc.assert(
    fc.property(
      projectsArb,
      fc.option(fc.oneof(refArb, labelArb, fc.string(), fc.integer()), { nil: undefined }),
      (projects, requested) => {
        const result = bindSupabaseProject(requested === undefined ? { query: "select 1" } : { query: "select 1", project_id: requested }, projects);
        if (!result.ok) return;
        expect(projects.some((project) => project.ref === result.args.project_id)).toBe(true);
        expect(result.args.query).toBe("select 1");
      },
    ),
  );
});

test("aeb99f971: SUPABASE_PROJECT_ID lists of label:ref entries parse back to the same projects", () => {
  fc.assert(
    fc.property(projectsArb, fc.constantFrom(",", ", ", " , "), (projects, separator) => {
      fc.pre(projects.length > 0);
      const value = projects.map(({ ref, label }) => (label === null ? ref : `${label}:${ref}`)).join(separator);
      expect(supabaseProjects([{ key: "SUPABASE_PROJECT_ID", value }])).toEqual(projects);
    }),
  );
});
