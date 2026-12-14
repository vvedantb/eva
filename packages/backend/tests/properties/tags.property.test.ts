import { afterAll, expect, test } from "bun:test";
import fc from "fast-check";
import { foreignSandboxDeployment, SANDBOX_TAG } from "../../convex/_sandbox/tags";
import { stubEnv, unstubAllEnvs } from "../_helpers/env";

afterAll(unstubAllEnvs);

const slugArb = fc.stringMatching(/^[a-z]{2,8}-[a-z]{2,8}-[0-9]{1,4}$/);

const otherTagsArb = fc.dictionary(
  fc.constantFrom(SANDBOX_TAG.managed, SANDBOX_TAG.env, SANDBOX_TAG.purpose, SANDBOX_TAG.repoId, "x"),
  fc.string(),
);

test("ab738cb0c: a sandbox tagged by another deployment is foreign, and our own or untagged sandbox never is", () => {
  fc.assert(
    fc.property(slugArb, fc.option(slugArb, { nil: undefined }), otherTagsArb, (own, owner, otherTags) => {
      stubEnv("CONVEX_CLOUD_URL", `https://${own}.convex.cloud`);
      const tags = owner === undefined ? otherTags : { ...otherTags, [SANDBOX_TAG.deployment]: owner };
      const foreign = foreignSandboxDeployment(tags);
      expect(foreign).toBe(owner !== undefined && owner !== own ? owner : null);
      expect(foreignSandboxDeployment({ ...otherTags, [SANDBOX_TAG.deployment]: own })).toBeNull();
    }),
  );
});
