import { readFileSync, writeFileSync } from "fs";
import { z } from "zod";
import { resolveExperimentalFlags } from "../../../convex/_auth/experimentalFlags";
import { sessionSystemPrompt } from "../../../convex/_sessions/coordinatorRules";
import { buildEditPrompt } from "../../../convex/_sessions/prompts";
import { buildStubMarkdown, listSystemSkills } from "../../../convex/_systemSkills/registry";
import { buildCustomInstructionsBlock } from "../../../convex/prompts";

/**
 * Runs as its own bundle, built from the source tree under test, so a variant's
 * prompts, skills and tool text all come from that tree and never from the runner's.
 */
const input = z
  .object({
    model: z.string(),
    branch: z.string(),
    owner: z.enum(["session", "project"]),
    role: z.enum(["business", "dev", "designer"]).optional(),
    prUrl: z.string().optional(),
    messages: z.array(z.string()).min(1),
  })
  .parse(JSON.parse(readFileSync(process.argv[2], "utf8")));

const PROJECT_LINE = 'In the sandbox for project "Agent quality".';
const RUNTIME_COMMANDS = { devCommand: "pnpm dev", startupCommands: [], backgroundCommands: ["npx convex dev"] };

const prompts = input.messages.map((message, index) =>
  buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: input.branch,
    message: input.owner === "project" ? `${PROJECT_LINE}\n\n${message}` : message,
    rootDirectory: "apps/web",
    customInstructionsBlock: buildCustomInstructionsBlock(input.role, undefined),
    devPort: 5173,
    followUp: index > 0,
    instructionsHeld: index > 0,
    platformHeld: index > 0,
    staticInSystemPrompt: true,
    runtime: {
      ownerKey: "session-fleet-eval",
      inProject: input.owner === "project",
      runsServices: input.owner === "session",
      prUrl: input.prUrl,
      askTeammatesEnabled: resolveExperimentalFlags(null).askTeammates,
      ...RUNTIME_COMMANDS,
    },
  }),
);

writeFileSync(
  process.argv[3],
  JSON.stringify({
    systemPrompt: sessionSystemPrompt(input.model, input.owner === "project" ? "project" : "standalone") ?? "",
    prompts,
    skills: listSystemSkills().map((skill) => ({
      name: skill.name,
      installed: skill.alwaysInstalled === true,
      stub: buildStubMarkdown(skill),
      content: skill.buildContent({
        owner: "vvedantb",
        name: "eva",
        rootDirectory: "apps/web",
        baseBranch: "main",
        devPort: 5173,
        ...RUNTIME_COMMANDS,
      }),
    })),
  }),
);
