import { readFileSync, writeFileSync } from "fs";
import { z } from "zod";
import { resolveExperimentalFlags } from "../../../convex/_auth/experimentalFlags";
import { sessionSystemPrompt } from "../../../convex/_sessions/coordinatorRules";
import { formatProjectTaskTable } from "../../../convex/_projects/taskTable";
import { buildEditPrompt } from "../../../convex/_sessions/prompts";
import { buildStubMarkdown, listSystemSkills } from "../../../convex/_systemSkills/registry";
import { buildCustomInstructionsBlock } from "../../../convex/prompts";
import { projectTaskRows } from "./projectTasks";

const input = z
  .object({
    model: z.string(),
    branch: z.string(),
    owner: z.enum(["session", "project"]),
    role: z.enum(["business", "dev", "designer"]).optional(),
    prUrl: z.string().optional(),
    prMergedBeforeBranch: z.boolean().optional(),
    tasks: z.array(z.object({
      numId: z.number(), title: z.string(), stage: z.enum(["launched", "in_review", "in_progress", "todo"]),
      prState: z.enum(["open", "draft", "merged", "closed"]).optional(), prUrl: z.string().optional(), latestReply: z.string().optional(),
    })),
    messages: z.array(z.string()).min(1),
  })
  .parse(JSON.parse(readFileSync(process.argv[2], "utf8")));

const PROJECT_LINE = 'In the sandbox for project "Agent quality".';
const taskTable = formatProjectTaskTable(projectTaskRows(input.tasks), "UTC");
const projectMessage = (message: string, isLast: boolean) =>
  [PROJECT_LINE, isLast ? taskTable : "", message].filter((block) => block !== "").join("\n\n");
const RUNTIME_COMMANDS = { devCommand: "pnpm dev", startupCommands: [], backgroundCommands: ["npx convex dev"] };

const prompts = input.messages.map((message, index) =>
  buildEditPrompt({
    repo: { owner: "vvedantb", name: "eva", baseBranch: "main" },
    branchName: input.branch,
    message: input.owner === "project" ? projectMessage(message, index === input.messages.length - 1) : message,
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
      prMergedBeforeBranch: input.prMergedBeforeBranch,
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
