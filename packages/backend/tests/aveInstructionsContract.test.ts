import { describe, expect, test } from "bun:test";
import { AVE_RULES, buildAveTurnPrompt } from "../convex/_ave/prompt";

const instructions = AVE_RULES;

describe("Manager Ave instructions", () => {
  test("carry no shell, logs or sandbox guidance", () => {
    for (const banned of ["npx ", "gh ", "vercel logs", "/tmp/repo", "Bash", "home repo"]) {
      expect(instructions).not.toContain(banned);
    }
  });

  test("never offer excluded tools", () => {
    for (const excluded of [
      "send_chat_message",
      "start_sandbox",
      "render_ui",
      "send_email",
      "create_automation",
      "schedule_session",
    ]) {
      expect(instructions).not.toContain(`\`${excluded}\``);
    }
  });

  test("keep the user's custom instructions", () => {
    expect(
      buildAveTurnPrompt({
        now: new Date(),
        user: { name: undefined, isAdmin: false },
        role: undefined,
        customInstructions: "Always answer in French.",
        message: "hi",
      }),
    ).toContain("Always answer in French.");
  });
});
