import { useEffect } from "react";
import { RouterProvider, type AnyRouter } from "@tanstack/react-router";
import { useConvexAuth } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useStableAuth } from "@vvedantb/ui";
import { convex } from "./lib/convex";
import { useAuth, useClerk } from "@clerk/react";
import { isClerkAPIResponseError } from "@clerk/react/errors";
import { getTokenThroughOutage } from "@eva/shared/tokenThroughOutage";
import { AuthLoadingScreen } from "./lib/components/AuthLoadingScreen";
import { writeSignedInHint } from "./lib/authHint";

function useConvexClerkAuth(): ReturnType<typeof useStableAuth> {
  const auth = useStableAuth();
  const clerk = useClerk();
  return {
    ...auth,
    getToken: (options = {}) =>
      getTokenThroughOutage(clerk, options, isClerkAPIResponseError),
  };
}

const convexAuth = { client: convex, useAuth: useConvexClerkAuth };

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

  /* eslint-disable no-effect/no-event-handler */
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
