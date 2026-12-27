/** The service that runs an app's sandboxes. */
export type SandboxProviderKind = "vercel" | "agent37" | "boat";

export const DEFAULT_SANDBOX_PROVIDER: SandboxProviderKind = "vercel";

const PROVIDER_LABELS: Record<SandboxProviderKind, string> = {
  vercel: "Vercel Sandbox",
  agent37: "Agent37",
  boat: "boat",
};

/**
 * `envKey` must be set on the app or its team before the provider can be
 * picked. The default has none: it can also use keys of a sibling app.
 */
export const SANDBOX_PROVIDER_OPTIONS: ReadonlyArray<{
  value: SandboxProviderKind;
  label: string;
  envKey?: string;
}> = [
  { value: "vercel", label: PROVIDER_LABELS.vercel },
  { value: "agent37", label: PROVIDER_LABELS.agent37, envKey: "AGENT37_API_KEY" },
  { value: "boat", label: PROVIDER_LABELS.boat, envKey: "BOAT_API_KEY" },
];

export function sandboxProviderLabel(provider: SandboxProviderKind): string {
  return PROVIDER_LABELS[provider];
}
