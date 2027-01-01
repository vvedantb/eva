import { expect, test } from "bun:test";
import { RECORDING_HELPER_PATH } from "@eva/shared/recordingChapters";
import { buildEditPrompt } from "../convex/_sessions/prompts";
import { SYSTEM_SKILLS } from "../convex/_systemSkills/registry";

const RECORD_START = `${RECORDING_HELPER_PATH} start /tmp/repo/recordings/`;

function captureSkill(): string {
  return SYSTEM_SKILLS["eva-capture"].buildContent({
    owner: "vvedantb",
    name: "eva",
    baseBranch: "main",
  });
}

function editPrompt(): string {
  return buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: "eva/some-branch",
    message: "make the save button obvious when dirty",
    rootDirectory: "apps/web",
    customInstructionsBlock: "",
  });
}

test("the session edit prompt sends capture work to eva-capture", () => {
  const prompt = editPrompt();
  expect(prompt).toContain("load the `eva-capture` skill");
  expect(prompt).not.toContain("record start");
});

test("eva-capture records to an absolute path", () => {
  const prompt = captureSkill();
  expect(prompt).toContain(RECORD_START);
  expect(prompt).toMatch(/ALWAYS.*absolute paths/i);
  expect(prompt).not.toMatch(/record start (?!\/)[\w<]/);
});

test("eva-capture tells the agent to verify the file is growing", () => {
  const prompt = captureSkill();
  expect(prompt).toMatch(/ls -la \/tmp\/repo\/recordings/);
  expect(prompt).toMatch(/0-byte/);
  expect(prompt).toMatch(/screenshot/i);
});
