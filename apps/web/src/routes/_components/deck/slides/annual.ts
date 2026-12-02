import type { DeckSlide } from "./types";
import { AnnualParked } from "./annual/g01-parked";
import { AnnualPhoneApp } from "./annual/g15-phone-app";
import { AnnualAroundChat } from "./annual/b04-around-chat";
import { AnnualAve } from "./annual/c09-ave";
import { AnnualCoordinator } from "./annual/c10-coordinator";
import { AnnualAutomations } from "./annual/g16-automations";
import { AnnualRemembers } from "./annual/g17-remembers";
import { AnnualIncidents } from "./annual/c11-incidents";
import { AnnualTeam } from "./annual/g18-team";
import { AnnualSkillsOverPipelines } from "./annual/g19-skills";
import { AnnualMerged } from "./annual/g20-merged";
import { AnnualPreviewComments } from "./annual/g21-preview-comments";
import { AnnualProvidersResearch } from "./annual/c12-providers-research";
import { AnnualTeamsBot } from "./annual/g22-teams-bot";
import { AnnualLearningFromOthers } from "./annual/c13-learning-from-others";
import { AnnualDifferently } from "./annual/c14-differently";
import { AnnualNextYear } from "./annual/g23-next-year";
import { ProjectVmemRecall } from "./annual/f05-vmem-recall";
import { AnnualChecks } from "./annual/g02-checks";
import { AnnualSkills } from "./annual/g03-skills";
import { AnnualFeedback } from "./annual/g04-feedback";
import { AnnualToday } from "./annual/g05-today";
import { AnnualUnderstanding } from "./annual/g06-understanding";
import { AnnualLiveData } from "./annual/g07-live-data";
import { AnnualJudgement } from "./annual/g08-judgement";
import { AnnualRepos } from "./annual/g10-repos";
import { AnnualConfigurable } from "./annual/g11-configurable";
import { AnnualCarePulseCleanup } from "./annual/g13-carepulse-cleanup";
import { AnnualOneOfEverything } from "./annual/g14-one-of-everything";
import { AnnualUnlocked } from "./annual/g12-unlocked";
import { AnnualPatchPackages } from "./annual/e03-patch-packages";
import { AnnualCarePulse } from "./annual/e02-carepulse";
import {
  SectionBee,
  SectionCarePulse,
  SectionEva,
  SectionFlowtape,
  SectionRedline,
  SectionVmem,
} from "./annual/f01-sections";
import {
  ProjectBee,
  ProjectFlowtape,
  ProjectRedline,
  ProjectVmem,
} from "./annual/f02-projects";
import { Slide05SimpleMode } from "./05-simple-mode";
import { Slide07Sandbox } from "./07-sandbox";
import { FridayPipeline } from "./friday/b19-pipeline";
import { FridayJevWhat } from "./friday/b20-jev-what";
import { FridayJevCarePulse } from "./friday/b21-jev-carepulse";
import { AnnualTitle } from "./annual/a01-title";
import { AnnualOrigin } from "./annual/a02-origin";
import { AnnualNumbers } from "./annual/a03-numbers";
import { AnnualAdoption } from "./annual/a04-adoption";
import { Slide09Team } from "./09-team";
import { AnnualImpact } from "./annual/a06-impact";
import { AnnualHow } from "./annual/a07-how";
import { AnnualDesign } from "./annual/a09-design";
import { AnnualCraft } from "./annual/a11-craft";
import { AnnualQuality } from "./annual/a12-quality";
import { AnnualPeople } from "./annual/a13-people";
import { AnnualUsers } from "./annual/a14-users";
import { AnnualAhead } from "./annual/a08-ahead";
import { AnnualFramework } from "./annual/a15-framework";
import { Slide15Closing } from "./15-closing";
import { AnnualFirstWeek } from "./annual/b02-first-week";
import { AnnualQ2 } from "./annual/b05-q2";
import { AnnualQ3 } from "./annual/b06-q3";
import { AnnualProviders } from "./annual/c01-providers";
import { AnnualHandoff } from "./annual/c03-handoff";
import { AnnualAccounts } from "./annual/c04-accounts";
import { AnnualMcp } from "./annual/c05-mcp";
import { AnnualSandboxEconomics } from "./annual/c07-sandbox-economics";
import { AnnualDesignSystem } from "./annual/d02-design-system";
import { AnnualFrontendPerf } from "./annual/d04-frontend-perf";
import { AnnualFastChecks } from "./annual/d03-checks";
import { AnnualLoadAndPages } from "./annual/d05-load-and-pages";
import { AnnualAbandoned } from "./annual/d06-abandoned";
import { AnnualLessons } from "./annual/d07-lessons";
import { AnnualDurable } from "./annual/d08-durable";

import { FridayReliability } from "./friday/b13-reliability";
import { FridayLimits } from "./friday/b18-limits";
/**
 * Annual CDM deck order, in sections: Eva, CarePulse, then the side projects
 * (vmem, flowtape, Redline, Bee), each opened by its own slide and painted in
 * its own colours (`section`). The framework map and the last word close it.
 * The index here is the slide number minus one.
 */
export const ANNUAL_SLIDES: DeckSlide[] = [
  {
    id: "a01-title",
    title: "Annual CDM",
    Component: AnnualTitle,
    steps: 0,
  },
  {
    id: "annual-s01-eva",
    title: "Eva",
    Component: SectionEva,
    steps: 0,
  },
  {
    id: "annual-b02-first-week",
    title: "Week one",
    Component: AnnualFirstWeek,
    steps: 3,
  },
  {
    id: "annual-b05-q2",
    title: "Work together",
    Component: AnnualQ2,
    steps: 3,
  },
  {
    id: "annual-b06-q3",
    title: "Make it dependable",
    Component: AnnualQ3,
    steps: 3,
  },
  {
    id: "a02-origin",
    title: "The story so far",
    Component: AnnualOrigin,
    steps: 3,
  },
  { id: "a07-how", title: "How it works", Component: AnnualHow, steps: 2 },
  {
    id: "annual-b04-around-chat",
    title: "Everything around the chat",
    Component: AnnualAroundChat,
    steps: 2,
  },
  {
    id: "a03-numbers",
    title: "What the year has produced",
    Component: AnnualNumbers,
    steps: 1,
  },
  {
    id: "a04-adoption",
    title: "How it took hold",
    Component: AnnualAdoption,
    steps: 1,
  },
  {
    id: "annual-g10-repos",
    title: "Every work codebase runs on Eva",
    Component: AnnualRepos,
    steps: 1,
  },
  {
    id: "09-team",
    title: "Built by the team",
    Component: Slide09Team,
    steps: 6,
  },
  {
    id: "annual-g18-team",
    title: "Built for a team",
    Component: AnnualTeam,
    steps: 2,
  },
  {
    id: "annual-g20-merged",
    title: "Eva's pull requests, merged into our work",
    Component: AnnualMerged,
    steps: 2,
  },
  {
    id: "a06-impact",
    title: "What it changed",
    Component: AnnualImpact,
    steps: 3,
  },
  {
    id: "annual-c01-providers",
    title: "Not tied to one supplier",
    Component: AnnualProviders,
    steps: 2,
  },
  {
    id: "annual-c03-handoff",
    title: "Change your mind mid-job",
    Component: AnnualHandoff,
    steps: 1,
  },
  {
    id: "annual-c04-accounts",
    title: "Bring your own account",
    Component: AnnualAccounts,
    steps: 2,
  },
  {
    id: "annual-c05-mcp",
    title: "Other tools can drive Eva",
    Component: AnnualMcp,
    steps: 4,
  },
  {
    id: "annual-g07-live-data",
    title: "Live data for everyone",
    Component: AnnualLiveData,
    steps: 3,
  },
  {
    id: "annual-c09-ave",
    title: "Manager Ave: one chat runs the rest",
    Component: AnnualAve,
    steps: 3,
  },
  {
    id: "annual-c10-coordinator",
    title: "Projects: many agents, one coordinator",
    Component: AnnualCoordinator,
    steps: 3,
  },
  {
    id: "annual-c13-learning-from-others",
    title: "Learning from other products",
    Component: AnnualLearningFromOthers,
    steps: 3,
  },
  {
    id: "annual-c12-providers-research",
    title: "Choosing where the work runs",
    Component: AnnualProvidersResearch,
    steps: 3,
  },
  {
    id: "07-sandbox",
    title: "Workspaces in under a second",
    Component: Slide07Sandbox,
    steps: 1,
  },
  {
    id: "annual-c07-sandbox-economics",
    title: "Workspaces clean up",
    Component: AnnualSandboxEconomics,
    steps: 4,
  },
  {
    id: "a09-design",
    title: "Decided on paper first",
    Component: AnnualDesign,
    steps: 3,
  },
  {
    id: "annual-d08-durable",
    title: "Finishing what it starts",
    Component: AnnualDurable,
    steps: 2,
  },
  {
    id: "friday-b13-reliability",
    title: "When it breaks",
    Component: FridayReliability,
    steps: 3,
  },
  {
    id: "annual-c11-incidents",
    title: "Incidents, and what they taught me",
    Component: AnnualIncidents,
    steps: 3,
  },
  {
    id: "a13-people",
    title: "Their problems set the agenda",
    Component: AnnualPeople,
    steps: 3,
  },
  {
    id: "a11-craft",
    title: "Measure it, do not guess",
    Component: AnnualCraft,
    steps: 1,
  },
  {
    id: "annual-d04-frontend-perf",
    title: "Three waits, measured and cut",
    Component: AnnualFrontendPerf,
    steps: 4,
  },
  {
    id: "annual-d03-checks",
    title: "Checks that agents wait on",
    Component: AnnualFastChecks,
    steps: 4,
  },
  {
    id: "annual-d05-load-and-pages",
    title: "Faster to open, faster to list",
    Component: AnnualLoadAndPages,
    steps: 3,
  },
  {
    id: "annual-d02-design-system",
    title: "One visual language",
    Component: AnnualDesignSystem,
    steps: 3,
  },
  {
    id: "a12-quality",
    title: "The bar is enforced",
    Component: AnnualQuality,
    steps: 2,
  },
  {
    id: "annual-g15-phone-app",
    title: "The phone app, built with AI",
    Component: AnnualPhoneApp,
    steps: 6,
  },
  {
    id: "annual-g14-one-of-everything",
    title: "One of everything",
    Component: AnnualOneOfEverything,
    steps: 5,
  },
  {
    id: "annual-g19-skills",
    title: "From pipelines to skills",
    Component: AnnualSkillsOverPipelines,
    steps: 3,
  },
  {
    id: "annual-d06-abandoned",
    title: "Knowing what to stop",
    Component: AnnualAbandoned,
    steps: 3,
  },
  {
    id: "annual-g01-parked",
    title: "Built, then parked",
    Component: AnnualParked,
    steps: 4,
  },
  {
    id: "annual-g22-teams-bot",
    title: "A Teams bot, twice",
    Component: AnnualTeamsBot,
    steps: 3,
  },
  {
    id: "a14-users",
    title: "Built for who uses it",
    Component: AnnualUsers,
    steps: 2,
  },
  {
    id: "05-simple-mode",
    title: "Simple Mode",
    Component: Slide05SimpleMode,
    steps: 1,
  },
  {
    id: "annual-g11-configurable",
    title: "Simple by default, configurable by choice",
    Component: AnnualConfigurable,
    steps: 3,
  },
  {
    id: "annual-g02-checks",
    title: "Ready, at a glance",
    Component: AnnualChecks,
    steps: 3,
  },
  {
    id: "annual-g21-preview-comments",
    title: "Comments on the live preview",
    Component: AnnualPreviewComments,
    steps: 3,
  },
  {
    id: "annual-g16-automations",
    title: "Work that starts itself",
    Component: AnnualAutomations,
    steps: 3,
  },
  {
    id: "friday-b19-pipeline",
    title: "Code review to live",
    Component: FridayPipeline,
    steps: 3,
  },
  {
    id: "annual-g04-feedback",
    title: "Every chat teaches Eva",
    Component: AnnualFeedback,
    steps: 3,
  },
  {
    id: "annual-g17-remembers",
    title: "Eva remembers",
    Component: AnnualRemembers,
    steps: 5,
  },
  {
    id: "annual-g05-today",
    title: "The Today page",
    Component: AnnualToday,
    steps: 2,
  },
  {
    id: "friday-b18-limits",
    title: "Same problems",
    Component: FridayLimits,
    steps: 3,
  },
  {
    id: "annual-d07-lessons",
    title: "Two lessons, one direction",
    Component: AnnualLessons,
    steps: 2,
  },
  {
    id: "annual-c14-differently",
    title: "What I'd do differently",
    Component: AnnualDifferently,
    steps: 3,
  },
  {
    id: "annual-e03-patch-packages",
    title: "Patch the package",
    Component: AnnualPatchPackages,
    steps: 3,
  },
  {
    id: "a08-ahead",
    title: "The bottleneck has moved",
    Component: AnnualAhead,
    steps: 2,
  },
  {
    id: "annual-s02-carepulse",
    title: "CarePulse",
    Component: SectionCarePulse,
    steps: 0,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-e02-carepulse",
    title: "CarePulse this year",
    Component: AnnualCarePulse,
    steps: 4,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-g03-skills",
    title: "Teaching the agent our codebase",
    Component: AnnualSkills,
    steps: 3,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-g13-carepulse-cleanup",
    title: "Leaving CarePulse cleaner",
    Component: AnnualCarePulseCleanup,
    steps: 4,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "friday-b20-jev-what",
    title: "What Jev is",
    Component: FridayJevWhat,
    steps: 4,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "friday-b21-jev-carepulse",
    title: "Jev inside CarePulse",
    Component: FridayJevCarePulse,
    steps: 2,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-g06-understanding",
    title: "AI writes the code, not the understanding",
    Component: AnnualUnderstanding,
    steps: 5,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-g08-judgement",
    title: "The judgement is still ours",
    Component: AnnualJudgement,
    steps: 4,
    theme: "light",
    section: "carepulse",
  },
  {
    id: "annual-s03-vmem",
    title: "vmem",
    Component: SectionVmem,
    steps: 0,
    section: "vmem",
  },
  {
    id: "annual-f01-vmem",
    title: "vmem: one memory for every AI",
    Component: ProjectVmem,
    steps: 3,
    section: "vmem",
  },
  {
    id: "annual-f05-vmem-recall",
    title: "How vmem recalls, and how I tested it",
    Component: ProjectVmemRecall,
    steps: 3,
    section: "vmem",
  },
  {
    id: "annual-s04-flowtape",
    title: "flowtape",
    Component: SectionFlowtape,
    steps: 0,
    section: "flowtape",
  },
  {
    id: "annual-f02-flowtape",
    title: "flowtape: click through, get a test",
    Component: ProjectFlowtape,
    steps: 2,
    section: "flowtape",
  },
  {
    id: "annual-s05-redline",
    title: "Redline",
    Component: SectionRedline,
    steps: 0,
    section: "redline",
  },
  {
    id: "annual-f03-redline",
    title: "Redline: every page, before and after",
    Component: ProjectRedline,
    steps: 2,
    section: "redline",
  },
  {
    id: "annual-s06-bee",
    title: "Bee",
    Component: SectionBee,
    steps: 0,
    section: "bee",
  },
  {
    id: "annual-f04-bee",
    title: "Bee: answers during the meeting",
    Component: ProjectBee,
    steps: 2,
    section: "bee",
  },
  {
    id: "annual-g12-unlocked",
    title: "What AI unlocked for me",
    Component: AnnualUnlocked,
    steps: 4,
  },
  {
    id: "annual-g23-next-year",
    title: "Next year, for me",
    Component: AnnualNextYear,
    steps: 3,
  },
  {
    id: "a15-framework",
    title: "Senior engineer, mapped",
    Component: AnnualFramework,
    steps: 1,
  },
  {
    id: "15-closing",
    title: "Built in Eva, by Eva",
    Component: Slide15Closing,
    steps: 0,
  },
];
