/** The service that runs an app's sandboxes. */
export type SandboxProviderKind = "vercel" | "agent37" | "boat";

export const DEFAULT_SANDBOX_PROVIDER: SandboxProviderKind = "vercel";

/**
 * `envKey` must be set on the app or its team before the provider can be
 * picked. The default has none: it can also use keys of a sibling app.
 */
export const SANDBOX_PROVIDER_OPTIONS: ReadonlyArray<{
  value: SandboxProviderKind;
  label: string;
  envKey?: string;
}> = [
  { value: "vercel", label: "Vercel Sandbox" },
  { value: "agent37", label: "Agent37", envKey: "AGENT37_API_KEY" },
  { value: "boat", label: "boat", envKey: "BOAT_API_KEY" },
];
