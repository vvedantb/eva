import type { Href, useRouter } from "expo-router";

export function chatHref(target: string, tab = "chat"): Href {
  return { pathname: "/chat/[target]/[tab]", params: { target, tab } };
}

export function projectHref({ projectId, tab = "coordinator", ...query }: { projectId: string; tab?: string; repo?: string; doc?: string }): Href {
  return { pathname: "/project/[projectId]/[tab]", params: { projectId, tab, ...query } };
}

export function automationHref(automationId: string, repo: string, tab = "runs"): Href {
  return { pathname: "/automation/[automationId]/[tab]", params: { automationId, repo, tab } };
}

export function reviewHref(repoId: string, prNumber: number | string, tab = "summary"): Href {
  return { pathname: "/review/[repoId]/[prNumber]/[tab]", params: { repoId, prNumber: String(prNumber), tab } };
}

/**
 * Opens a tab of the screen for the entity that `idParams` name. A screen already showing that entity
 * takes the new tab in place, so drafts and scroll position survive.
 */
export function switchScreenTab(router: Pick<ReturnType<typeof useRouter>, "navigate">, href: Href, ...idParams: string[]) {
  router.navigate(href, {
    dangerouslySingular: (_name, params) => {
      const ids = idParams.map((key) => params[key]);
      return ids.every((id) => typeof id === "string") ? ids.join("/") : undefined;
    },
  });
}
