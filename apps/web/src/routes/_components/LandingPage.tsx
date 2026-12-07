import { lazy, Suspense } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@vvedantb/ui";
import { newLandingEnabled } from "@/env/client";
import { LandingCompact } from "./landing/LandingCompact";
import { LandingHero } from "./landing/LandingHero";
import { LandingNav } from "./landing/LandingNav";
import { markLandingRoot } from "./landing/markLandingRoot";

const isDev = import.meta.env.DEV;

const loadLandingSections = () => import("./landing/LandingSections");
const LandingSections = lazy(() =>
  loadLandingSections().then((m) => ({ default: m.LandingSections })),
);
const LandingFooter = lazy(() =>
  loadLandingSections().then((m) => ({ default: m.LandingFooter })),
);

interface LandingPageProps {
  agentRedirect?: boolean;
}

/**
 * Marketing page. Thin orchestrator — every section owns its own copy and
 * layout, and all strings live in `landing/landingContent.ts`.
 *
 * `VITE_NEW_LANDING` picks between this and `LandingCompact`. Both read the
 * same content file, so the choice is one of depth, not of message: the full
 * page walks through each feature with a live mock, the compact one names them
 * all on a single screen.
 */
export function LandingPage({ agentRedirect }: LandingPageProps) {
  if (agentRedirect) {
    return <div className="min-h-dvh w-full bg-background" />;
  }

  if (!newLandingEnabled) {
    return (
      <>
        <LandingCompact />
        <AgentSignIn />
      </>
    );
  }

  return (
    <div id="top" ref={markLandingRoot} className="min-h-dvh bg-background">
      <LandingNav />

      <main>
        <LandingHero />
        <Suspense fallback={null}>
          <LandingSections />
        </Suspense>
      </main>

      <Suspense fallback={null}>
        <LandingFooter />
      </Suspense>

      <AgentSignIn />
    </div>
  );
}

function AgentSignIn() {
  const navigate = useNavigate();

  if (!isDev) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <Button
        size="sm"
        variant="outline"
        className="shadow-lg"
        onClick={() => {
          navigate({ to: "/", search: { agent: true } });
        }}
      >
        Sign in as Eva
      </Button>
    </div>
  );
}
