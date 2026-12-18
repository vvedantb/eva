import type { BackgroundAgentEntry } from "@eva/backend";

export function isVisibleBackgroundAgent(agent: BackgroundAgentEntry): boolean {
  return agent.status === "running" && agent.backgrounded === true;
}

export function backgroundAgentTitle(agent: Pick<BackgroundAgentEntry, "description">): string {
  return agent.description?.trim() || "Background agent";
}

export function backgroundAgentStatusLine(agent: Pick<BackgroundAgentEntry, "status" | "backgrounded">): string {
  const status = agent.status.replaceAll("_", " ");
  return `${status.charAt(0).toUpperCase()}${status.slice(1)}${agent.backgrounded ? " · backgrounded" : ""}`;
}

export function backgroundAgentsLabel(count: number): string {
  return `${count} ${count === 1 ? "agent" : "agents"}`;
}

export function backgroundAgentStopCopy(title: string | undefined): { title: string; description: string; confirmLabel: string } {
  return {
    title: "Stop this background agent?",
    description: `${title ? `"${title}"` : "The agent"} stops before it finishes. This cannot be undone.`,
    confirmLabel: "Stop agent",
  };
}

export const BACKGROUND_AGENT_STOP_FAILED = "Couldn't stop background agent";
