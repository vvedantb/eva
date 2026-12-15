import {
  createRootRouteWithContext,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { useAuth } from "@clerk/react";
import { NuqsAdapter } from "@/lib/nuqsTanstackAdapter";
import { Analytics } from "@vercel/analytics/react";
import { TooltipProvider } from "@vvedantb/ui";
import { ClientProvider } from "@/lib/components/ClientProvider";
import { AppToaster } from "@/lib/components/AppToaster";
import { AppShell } from "@/lib/components/AppShell";
import { ChangelogDialogGate } from "@/lib/components/ChangelogDialogGate";
import { IS_EMBEDDED } from "@/lib/embed/embedded";
import { EmbedNavigationBridge } from "@/lib/embed/EmbedNavigationBridge";
import { useDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import { PrCloseDialogHost } from "@/lib/components/pr-menu/PrCloseDialogHost";

const PreviewMiniPlayer = lazy(() =>
  import("@/lib/components/sandbox/PreviewMiniPlayer").then((m) => ({
    default: m.PreviewMiniPlayer,
  })),
);
const PreviewIframeHost = lazy(() =>
  import("@/lib/components/sandbox/previewIframeHost").then((m) => ({
    default: m.PreviewIframeHost,
  })),
);

/**
 * `getConvexToken` is Clerk's Convex token: a loader reads with it before the
 * page draws (`queryBeforeDraw`), as on a cold link the router draws nothing
 * until its loaders end and the Convex client signs in only after the root draws.
 */
export interface RouterContext {
  isSignedIn: boolean;
  getConvexToken: () => Promise<string | null>;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
});

function RootComponent() {
  useDocumentTitle();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isSignedIn } = useAuth();

  const anonymousLanding = pathname === "/" && isSignedIn !== true;

  const app = (
    <>
      <NuqsAdapter>
        <AppShell>
          <Outlet />
        </AppShell>
        <Suspense fallback={null}>
          <PreviewMiniPlayer />
          <PreviewIframeHost />
        </Suspense>
      </NuqsAdapter>
      {IS_EMBEDDED ? <EmbedNavigationBridge /> : null}
      <AppToaster />
      {IS_EMBEDDED ? null : <Analytics />}
    </>
  );

  return (
    <TooltipProvider>
      {anonymousLanding ? (
        app
      ) : (
        <ClientProvider>
          {app}
          {IS_EMBEDDED ? null : <ChangelogDialogGate />}
          <PrCloseDialogHost />
        </ClientProvider>
      )}
    </TooltipProvider>
  );
}
