import { begin, finish, sampled } from "./lib/rum";
import { convex, hadSession } from "./lib/appStartup";
import { lazyClerkUI, MotionProvider } from "@vvedantb/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { ClerkProvider } from "@clerk/react";
import { queryClient } from "./lib/queryClient";
import { routeTree } from "./routeTree.gen";
import { createAppHistory } from "./lib/history";
import { toDisplayRepoHref, toInternalRepoHref } from "./lib/utils/repoUrl";
import { clientEnv } from "./env/client";
import { DeploymentErrorFallback } from "./lib/components/DeploymentErrorFallback";
import { RouteNotFound } from "./lib/components/RouteNotFound";
import {
  claimStaleDeployReload,
  installStaleDeployReload,
  isChunkLoadError,
  reloadForStaleDeploy,
} from "@vvedantb/ui/client";
import { migrateLegacyStorageKeys } from "./lib/migrateLegacyStorageKeys";
import { takeNavDirection } from "./lib/railNavDirection";
import { markNavigated } from "./lib/firstLoad";
import { InnerApp } from "./InnerApp";
import "./fonts";
import "./globals.css";

migrateLegacyStorageKeys();

function closeConvexBeforeReload() {
  try {
    convex.close().catch(() => undefined);
  } catch {
  }
}

installStaleDeployReload({
  onBeforeReload: closeConvexBeforeReload,
});

const router = createRouter({
  routeTree,
  basepath: import.meta.env.BASE_URL,
  history: createAppHistory(),
  context: { isSignedIn: false },
  defaultErrorComponent: DeploymentErrorFallback,
  defaultNotFoundComponent: RouteNotFound,
  defaultPreload: "intent",
  defaultPreloadDelay: 100,
  defaultViewTransition: {
    types: ({ fromLocation, toLocation }) => {
      if (fromLocation === undefined) return false;
      const nav = takeNavDirection();
      if (nav?.source === "rail") return ["page", `rail-${nav.direction}`];
      const pageSwap =
        !isSameEntity(fromLocation.pathname, toLocation.pathname) &&
        leafRouteId(fromLocation.pathname) !== leafRouteId(toLocation.pathname);
      if (!pageSwap) return false;
      return nav ? ["page", `nav-${nav.direction}`] : ["page"];
    },
  },
  rewrite: {
    input: ({ url }) => {
      url.pathname = toInternalRepoHref(url.pathname);
      return url;
    },
    output: ({ url }) => {
      url.pathname = toDisplayRepoHref(url.pathname);
      return url;
    },
  },
});

router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
  if (fromLocation && fromLocation.pathname !== toLocation.pathname) {
    markNavigated();
  }
});

if (sampled) {
  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    if (!fromLocation || fromLocation.pathname === toLocation.pathname) return;
    begin("pageNavigation");
    const from = fromLocation.pathname.split("/");
    const to = toLocation.pathname.split("/");
    if (toLocation.pathname === "/inbox") begin("inboxOpen");
    if (to.length >= 4 && from.length >= 4 && (from[1] !== to[1] || from[2] !== to[2])) begin("repoSwitch");
    if (to[3] === "projects" && to[4] && from[4] !== to[4]) begin("projectSwitch");
    if (to[3] === "sessions" && to[4] && from[4] !== to[4]) begin("sessionSwitch");
    if (to.includes("pulls") || to.includes("reviews")) begin("prOpen");
    if (toLocation.pathname.includes("/sessions/")) {
      begin("chatOpen");
      if (fromLocation.pathname.includes("/sessions/")) begin("tabSwitch");
    }
  });
  router.subscribe("onResolved", () => {
    finish("pageNavigation");
    finish("repoSwitch");
    finish("projectSwitch");
    finish("sessionSwitch");
    finish("inboxOpen");
    finish("prOpen");
    finish("tabSwitch");
  });
}

const ENTITY_PREFIX =
  /^(.*?\/(?:sessions|projects|reviews|docs|testing-arena)\/[^/]+)(?:\/|$)/;

function isSameEntity(from: string, to: string): boolean {
  const entity = ENTITY_PREFIX.exec(from)?.[1];
  return entity !== undefined && entity === ENTITY_PREFIX.exec(to)?.[1];
}

function leafRouteId(pathname: string): string | undefined {
  return router.getMatchedRoutes(pathname).foundRoute?.id;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function reloadOnStaleChunk(error: Error) {
  if (!isChunkLoadError(error)) return;
  if (!claimStaleDeployReload()) return;
  closeConvexBeforeReload();
  reloadForStaleDeploy({ error });
}

if (hadSession) {
  void import("@/lib/components/AppShellChrome").catch(reloadOnStaleChunk);
}
const { matchedRoutes } = router.getMatchedRoutes(
  toInternalRepoHref(window.location.pathname),
);
for (const route of matchedRoutes) {
  void router.loadRouteChunk(route)?.catch(reloadOnStaleChunk);
}

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <MotionProvider reducedMotion="never">
          <ClerkProvider
            ui={{ ClerkUI: lazyClerkUI(clientEnv.VITE_CLERK_PUBLISHABLE_KEY) }}
            publishableKey={clientEnv.VITE_CLERK_PUBLISHABLE_KEY}
            signInFallbackRedirectUrl="/home"
            signUpFallbackRedirectUrl="/home"
          >
            <InnerApp hadSession={hadSession} router={router} />
          </ClerkProvider>
        </MotionProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
