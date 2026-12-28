import { useAuth, useClerk } from "@clerk/react";
import { publishSamples } from "@/lib/rum";
import { servePreviewLinks } from "@/previewAuth/connectedTab";
import { restorePreview } from "./sandbox/previewPrefetch";
import { useQuery } from "convex-helpers/react/cache/hooks";
import {
  useConvexAuth,
  useMutation,
  AuthLoading,
  Authenticated,
  Unauthenticated,
} from "convex/react";
import usePresence from "@convex-dev/presence/react";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache/provider";
import { BlurPidEffect } from "@/lib/components/BlurPidEffect";
import { PageMotionProvider } from "@/lib/components/PageMotionProvider";
import { FaviconController } from "@/lib/components/FaviconController";
import { ThemeModeProvider } from "@/lib/components/ThemeModeProvider";
import { lazy, Suspense, useEffect, useRef } from "react";
import { Navigate, useLocation } from "@tanstack/react-router";
import {
  ensureRuntimeVisibility,
  useEnsureUser,
} from "@vvedantb/ui";
import { ThemeProvider } from "../contexts/ThemeContext";
import { AuthLoadingScreen } from "./AuthLoadingScreen";
import { EnsureUserGate } from "./EnsureUserGate";
import { MaintenanceGate } from "./MaintenanceScreen";
import { useDevWelcomeSetupPreview } from "@/lib/dev/preview";
import { convex } from "@/lib/convex";
import { setConvexAuthenticated } from "@/lib/convexPrefetch";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";

ensureRuntimeVisibility();

function EnsureUser({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useConvexAuth();
  const ensureUser = useEnsureUser(api.auth.ensureUserExists);
  return (
    <EnsureUserGate isAuthenticated={isAuthenticated} {...ensureUser}>
      {children}
    </EnsureUserGate>
  );
}

function TrackConvexAuth() {
  const { isAuthenticated } = useConvexAuth();
  const { sessionId } = useAuth();
  const clerk = useClerk();
  useEffect(() => {
    setConvexAuthenticated(isAuthenticated);
    if (isAuthenticated && sessionId) {
      restorePreview(sessionId, (args) =>
        convex.action(api.sandbox.getPreviewUrl, args),
      );
      const stopMetrics = publishSamples(async samples => {
        if (clerk.session?.id === sessionId)
          await convex.mutation(api.performanceMetrics.collect, { compact: window.innerWidth < 768, samples });
      });
      const stopLinks = servePreviewLinks(async (args) => {
        if (clerk.session?.id !== sessionId || clerk.session.status !== "active")
          return { ready: false, url: "" };
        return convex.action(api.sandbox.openPreviewLink, args);
      });
      return () => {
        stopMetrics?.();
        stopLinks?.();
      };
    }
  }, [clerk, isAuthenticated, sessionId]);
  return null;
}

const WelcomeSetupDialog = lazy(() =>
  import("./onboarding/WelcomeSetupDialog").then((m) => ({
    default: m.WelcomeSetupDialog,
  })),
);

function WelcomeSetupGate() {
  const onboarding = useQuery(api.auth.getOnboardingStatus);
  const isPreview = useDevWelcomeSetupPreview();
  if (!isPreview && !onboarding?.show) return null;
  return (
    <Suspense fallback={null}>
      <WelcomeSetupDialog />
    </Suspense>
  );
}

function PresenceHeartbeat() {
  const userId = useQuery(api.auth.me);
  if (!userId) return null;
  return <PresenceInner userId={userId} />;
}

const PATH_UPDATE_DEBOUNCE_MS = 400;

function PresenceInner({ userId }: { userId: Id<"users"> }) {
  usePresence(api.presence, "platform", userId);
  const location = useLocation();
  const updatePath = useMutation(api.presence.updatePath);
  const lastPathRef = useRef("");
  const path = `${location.pathname}${location.searchStr}`;

  useEffect(() => {
    if (path === lastPathRef.current) return;
    const timer = setTimeout(() => {
      lastPathRef.current = path;
      updatePath({ path }).catch(() => {});
    }, PATH_UPDATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [path, updatePath]);

  return null;
}

const QUERY_CACHE_EXPIRATION_MS = 60_000;
const QUERY_CACHE_MAX_IDLE_ENTRIES = 50;

export function ClientProvider({ children }: { children: React.ReactNode }) {
  "use no memo";
  return (
    <ConvexQueryCacheProvider
      expiration={QUERY_CACHE_EXPIRATION_MS}
      maxIdleEntries={QUERY_CACHE_MAX_IDLE_ENTRIES}
    >
      <TrackConvexAuth />
      <EnsureUser>
        <ThemeModeProvider>
          <PageMotionProvider>
            <MaintenanceGate>{children}</MaintenanceGate>
            <FaviconController />
          </PageMotionProvider>
        </ThemeModeProvider>
      </EnsureUser>
    </ConvexQueryCacheProvider>
  );
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AuthLoading>
        <AuthLoadingScreen />
      </AuthLoading>
      <Unauthenticated>
        <Navigate to="/" />
      </Unauthenticated>
      <Authenticated>
        <ThemeProvider>
          {children}
          <BlurPidEffect />
          <PresenceHeartbeat />
          <WelcomeSetupGate />
        </ThemeProvider>
      </Authenticated>
    </>
  );
}
