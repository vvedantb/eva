import { lazy, Suspense, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@vvedantb/ui";
import { newLandingEnabled } from "@/env/client";
import { LandingCompact } from "./landing/LandingCompact";
import { LandingHero } from "./landing/LandingHero";
import { LandingNav } from "./landing/LandingNav";
import { markLandingRoot } from "./landing/markLandingRoot";

const INSTRUMENT_SANS_HREF =
  "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap";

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

export function LandingPage({ agentRedirect }: LandingPageProps) {
  useEffect(() => {
    if (!newLandingEnabled) return;
    const existing = document.querySelector(
      `link[href="${INSTRUMENT_SANS_HREF}"]`,
    );
    if (existing) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = INSTRUMENT_SANS_HREF;
    document.head.appendChild(link);
  }, []);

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
          void navigate({ to: "/", search: { agent: true } });
        }}
      >
        Sign in as Eva
      </Button>
    </div>
  );
}
