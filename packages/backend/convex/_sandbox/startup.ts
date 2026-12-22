import { v, type Infer } from "convex/values";

/**
 * What an active sandbox still waits for; unset means nothing.
 * `setup`: the checkout, then services. `services`: turns may run.
 * `linked_repos`: services are up, the linked clones are not.
 */
export const sandboxStartupValidator = v.union(
  v.literal("setup"),
  v.literal("services"),
  v.literal("linked_repos"),
);
export type SandboxStartup = Infer<typeof sandboxStartupValidator>;

export const sandboxStartupEventValidator = v.union(
  v.literal("checkout_done"),
  v.literal("services_done"),
  v.literal("linked_repos_done"),
  v.literal("failed"),
);
export type SandboxStartupEvent = Infer<typeof sandboxStartupEventValidator>;

/** `services_done` in `setup` means only linked clones are left: every other start reports its checkout first. */
export function nextSandboxStartup(
  state: SandboxStartup | undefined,
  event: SandboxStartupEvent,
): SandboxStartup | undefined {
  switch (event) {
    case "checkout_done":
      return state === "setup" ? "services" : state;
    case "services_done":
      return state === "setup" || state === "linked_repos"
        ? "linked_repos"
        : undefined;
    case "linked_repos_done":
    case "failed":
      return undefined;
  }
}

export function sandboxBlocksTurns(state: SandboxStartup | undefined): boolean {
  return state === "setup" || state === "linked_repos";
}

export function sandboxServicesStarting(
  state: SandboxStartup | undefined,
): boolean {
  return state === "setup" || state === "services";
}

/** Every status but `active` ends the startup, so no stop or restart can inherit it. */
export function inactiveSandboxPatch(
  status: "starting" | "stopping" | "closed",
) {
  return { status, sandboxStartup: undefined, updatedAt: Date.now() };
}
