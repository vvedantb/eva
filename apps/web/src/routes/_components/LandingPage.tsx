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
    <div
      id="top"
      ref={markLandingRoot}
      // design-check-ignore-next-line — Lutz Ultra Silk page base matches reference fade to #060606
      className="min-h-dvh bg-background dark:bg-[#060606]"
    >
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
