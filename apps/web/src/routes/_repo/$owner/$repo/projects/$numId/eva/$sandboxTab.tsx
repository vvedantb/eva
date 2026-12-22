import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  isDiffView,
  isLegacyDesktopSandboxTab,
  isLegacyDiffsSandboxTab,
  isLegacyPrSandboxTab,
  reviewPathFromSearch,
  splitCorruptedSandboxTabParam,
} from "@/lib/search-params";
import { PROJECT_PREVIEW_TAB } from "@eva/shared/projectPreview";
import {
  isProjectSandboxTab,
  PROJECT_DEFAULT_SANDBOX_TAB,
  PROJECT_PREVIEW_PANEL_TAB,
} from "@/lib/components/projects/projectSandboxTabs";

function redirectToProjectReview(args: {
  owner: string;
  repo: string;
  numId: string;
  search: Record<string, unknown>;
  diffView?: string;
  diffFile?: string;
}) {
  const dest = reviewPathFromSearch({
    prTab: args.search.prTab,
    diffView:
      args.diffView !== undefined && isDiffView(args.diffView)
        ? args.diffView
        : args.search.diffView,
  });

  if (dest.kind === "summary") {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva/review/summary",
      params: {
        owner: args.owner,
        repo: args.repo,
        numId: args.numId,
      },
      search: {
        ...args.search,
        prTab: undefined,
        diffView: undefined,
        ...(args.diffFile !== undefined ? { diffFile: args.diffFile } : {}),
      },
      replace: true,
    });
  }

  if (dest.kind === "timeline") {
    throw redirect({
      to: "/$owner/$repo/projects/$numId/eva/review/timeline",
      params: {
        owner: args.owner,
        repo: args.repo,
        numId: args.numId,
      },
      search: {
        ...args.search,
        prTab: undefined,
        diffView: undefined,
        ...(args.diffFile !== undefined ? { diffFile: args.diffFile } : {}),
      },
      replace: true,
    });
  }

  throw redirect({
    to: "/$owner/$repo/projects/$numId/eva/review/diffs/$diffView",
    params: {
      owner: args.owner,
      repo: args.repo,
      numId: args.numId,
      diffView: dest.diffView,
    },
    search: {
      ...args.search,
      prTab: undefined,
      diffView: undefined,
      ...(args.diffFile !== undefined ? { diffFile: args.diffFile } : {}),
    },
    replace: true,
  });
}

export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/eva/$sandboxTab",
)({
  beforeLoad: ({ params, search }) => {
    const corrupted = splitCorruptedSandboxTabParam(params.sandboxTab);
    if (corrupted) {
      if (
        isLegacyDiffsSandboxTab(corrupted.tab) ||
        isLegacyPrSandboxTab(corrupted.tab) ||
        corrupted.tab === "review"
      ) {
        redirectToProjectReview({
          owner: params.owner,
          repo: params.repo,
          numId: params.numId,
          diffView: corrupted.diffView,
          diffFile: corrupted.diffFile,
          search: {},
        });
      }
      const sandboxTab = isLegacyDesktopSandboxTab(corrupted.tab)
        ? "computer"
        : isProjectSandboxTab(corrupted.tab)
          ? corrupted.tab
          : PROJECT_DEFAULT_SANDBOX_TAB;
      throw redirect({
        to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
        params: {
          owner: params.owner,
          repo: params.repo,
          numId: params.numId,
          sandboxTab,
        },
        search: {
          diffFile: corrupted.diffFile,
          diffView: corrupted.diffView,
          ...(corrupted.file !== undefined ? { file: corrupted.file } : {}),
        },
        replace: true,
      });
    }
    if (isLegacyDesktopSandboxTab(params.sandboxTab)) {
      throw redirect({
        to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
        params: {
          owner: params.owner,
          repo: params.repo,
          numId: params.numId,
          sandboxTab: "computer",
        },
        replace: true,
      });
    }
    if (
      isLegacyPrSandboxTab(params.sandboxTab) ||
      isLegacyDiffsSandboxTab(params.sandboxTab) ||
      params.sandboxTab === "review"
    ) {
      redirectToProjectReview({
        owner: params.owner,
        repo: params.repo,
        numId: params.numId,
        search,
      });
    }
    if (params.sandboxTab === PROJECT_PREVIEW_PANEL_TAB) {
      throw redirect({
        to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
        params: { ...params, sandboxTab: PROJECT_PREVIEW_TAB },
        search: true,
        replace: true,
      });
    }
    if (!isProjectSandboxTab(params.sandboxTab)) {
      throw redirect({
        to: "/$owner/$repo/projects/$numId/eva/$sandboxTab",
        params: {
          owner: params.owner,
          repo: params.repo,
          numId: params.numId,
          sandboxTab: PROJECT_DEFAULT_SANDBOX_TAB,
        },
      });
    }
  },
  component: () => null,
});
