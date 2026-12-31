export const WELCOME_INTRO = {
  lead: "Eva connects to your GitHub codebases, runs code in remote sandboxes, and ships work through sessions, projects, and pull requests — all from one platform.",
  close: "Pick a codebase from home to get started — we'll help you personalize Eva first.",
};

export const WELCOME_STEPS = [
  { key: "intro", label: "How Eva works", description: "Here’s how the platform works." },
  { key: "role", label: "Your role", description: "Tell us how you’d like Eva to communicate." },
  { key: "theme", label: "Theme", description: "Choose light or dark mode and an accent color." },
  { key: "typography", label: "Typography", description: "Fine-tune fonts, spacing, and corner radius." },
  { key: "updates", label: "Updates", description: "Choose how Eva emails you." },
] satisfies ReadonlyArray<{ key: string; label: string; description: string }>;

export type WelcomeStepKey = (typeof WELCOME_STEPS)[number]["key"];
