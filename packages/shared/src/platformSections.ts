/** Eva's four places to work, as the web home and welcome setup describe them; each app adds its own icon by `key`. */
export const PLATFORM_SECTIONS = [
  {
    key: "projects",
    label: "Projects",
    shortDesc: "Autonomous feature builder",
    longDesc:
      "Eva plans and executes large features end-to-end — tasks, PRs, and reviews — without interrupting your flow.",
  },
  {
    key: "sessions",
    label: "Sessions",
    shortDesc: "Interactive pair programming",
    longDesc:
      "Chat with Eva in real time to iterate on ideas, debug issues, and ship incremental changes fast.",
  },
  {
    key: "quickTasks",
    label: "Quick Tasks",
    shortDesc: "Small fixes & changes",
    longDesc:
      "Ship one-off fixes and small changes without spinning up a full project or session.",
  },
  {
    key: "documents",
    label: "Documents",
    shortDesc: "AI-assisted docs",
    longDesc:
      "Generate and maintain specs, PRDs, and runbooks — kept in sync with your actual codebase.",
  },
] satisfies ReadonlyArray<{ key: string; label: string; shortDesc: string; longDesc: string }>;

export type PlatformSectionKey = (typeof PLATFORM_SECTIONS)[number]["key"];
