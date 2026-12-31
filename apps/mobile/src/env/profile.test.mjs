import assert from "node:assert/strict";
import { test } from "node:test";
import { stubModules } from "./testModules.mjs";

stubModules({});
const profile = await import("./profile.ts");

test("Evalucom is the default and comes from the build env", () => {
  for (const raw of [null, "", "nonsense"]) assert.equal(profile.parseProfileId(raw), "evalucom");
  assert.equal(profile.getActiveProfile().id, "evalucom");
  assert.equal(profile.PUBLISHABLE_KEY, "pk_test_evalucom");
  assert.equal(profile.getActiveProfile().convexUrl, "https://evalucom.convex.cloud");
  assert.equal(profile.WEB_URL, "https://evalucom.example");
});

test("switching moves the live bindings to Personal and back", () => {
  profile.setActiveProfile(profile.parseProfileId("personal"));
  assert.equal(profile.PUBLISHABLE_KEY, "pk_live_Y2xlcmsucHJvamVjdHYudWsk");
  assert.equal(profile.getActiveProfile().convexUrl, "https://dazzling-dogfish-581.eu-west-1.convex.cloud");
  assert.equal(profile.WEB_URL, "https://eva.projectv.uk");
  profile.setActiveProfile("evalucom");
  assert.equal(profile.WEB_URL, "https://evalucom.example");
});
