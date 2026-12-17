import { useEffect } from "react";
import { RouterProvider, type AnyRouter } from "@tanstack/react-router";
import { useConvexAuth } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useStableAuth } from "@vvedantb/ui";
import { convex } from "./lib/convex";
import { useAuth } from "@clerk/react";
import { AuthLoadingScreen } from "./lib/components/AuthLoadingScreen";
import { writeSignedInHint } from "./lib/authHint";

const convexAuth = { client: convex, useAuth: useStableAuth };

function AuthTiming() {
  const { isAuthenticated } = useConvexAuth();
  useEffect(() => {
    if (isAuthenticated && !performance.getEntriesByName("eva-convex-ready").length)
      performance.mark("eva-convex-ready");
  }, [isAuthenticated]);
  return null;
}

export function InnerApp({
  hadSession,
  router,
}: {
  hadSession: boolean;
  router: AnyRouter;
}) {
  const { isLoaded, isSignedIn } = useAuth();

  /* eslint-disable no-effect/no-event-handler --
     Clerk resolving the session is the event, and it happens outside React:
     the cookie write and the router invalidation both have to follow it. */
  useEffect(() => {
    if (!isLoaded) return;
    if (!performance.getEntriesByName("eva-clerk-ready").length) performance.mark("eva-clerk-ready");
    writeSignedInHint(isSignedIn ?? false);
    if (!hadSession && isSignedIn) {
      void router.invalidate();
    }
  }, [isLoaded, isSignedIn]);
  /* eslint-enable no-effect/no-event-handler */

  if (!isLoaded && hadSession) {
    return <AuthLoadingScreen />;
  }

  return (
    <ConvexProviderWithClerk {...convexAuth}>
      <AuthTiming />
      <RouterProvider
        router={router}
        context={{ isSignedIn: isSignedIn ?? false }}
      />
    </ConvexProviderWithClerk>
  );
}
