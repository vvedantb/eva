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
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache/provider";
import { BlurPidEffect } from "@/lib/components/BlurPidEffect";
import { PageMotionProvider } from "@/lib/components/PageMotionProvider";
import { FaviconController } from "@/lib/components/FaviconController";
import { ThemeModeProvider } from "@/lib/components/ThemeModeProvider";
import { lazy, Suspense, useEffect } from "react";
import { Navigate, useLocation } from "@tanstack/react-router";
import {
  ensureRuntimeVisibility,
  useDocumentVisible,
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

const PATH_UPDATE_DEBOUNCE_MS = 400;
const VISIT_RETRY_MS = 10_000;

function PresenceHeartbeat() {
  const userId = useQuery(api.auth.me);
  const visible = useDocumentVisible();
  const location = useLocation();
  const visit = useMutation(api.presence.visit);
  const path = `${location.pathname}${location.searchStr}`;

  useEffect(() => {
    if (!visible || !userId) return;
    let timer: number | undefined = window.setTimeout(() => void send(path), PATH_UPDATE_DEBOUNCE_MS);
    async function send(currentPath?: string) {
      const next = await visit({ path: currentPath }).catch(() => null);
      if (timer === undefined) return;
      timer = window.setTimeout(
        () => void send(next === null ? currentPath : undefined),
        next ?? VISIT_RETRY_MS,
      );
    }
    return () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
  }, [path, userId, visible, visit]);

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
