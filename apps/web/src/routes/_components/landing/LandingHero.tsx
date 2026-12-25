import { SignUpButton } from "@clerk/react";
import { IconBrandGithub } from "@tabler/icons-react";
import { Button } from "@vvedantb/ui";
import { LandingTaskDetailMock } from "../LandingTaskDetailMock";
import { EVA_GITHUB_URL, LANDING_AGENTS, LANDING_HERO } from "./landingContent";
import { LandingUltraSilkBackdrop } from "./LandingUltraSilkBackdrop";

type LandingHeroProps = {
  compact?: boolean;
};

export function LandingHero({ compact = false }: LandingHeroProps) {
  if (compact) {
    return <LandingHeroCompact />;
  }

  return (
    <section className="relative min-h-[90vh] overflow-hidden pb-20 sm:pb-28">
      {/* Dark silk backdrop — only visible in dark mode */}
      <LandingUltraSilkBackdrop />

      {/* Light mode fallback atmosphere */}
      <div
        aria-hidden
        className="landing-atmosphere landing-grain pointer-events-none absolute inset-0 z-0 dark:hidden"
      />

      {/* Hero content */}
      <div className="relative z-10 flex flex-col items-center px-5 pt-32 text-center sm:px-8 sm:pt-40 lg:px-10">
        {/* Headline — Instrument Sans, tight tracking */}
        <h1 className="landing-hero-headline max-w-4xl text-balance text-4xl font-semibold leading-[1.1] tracking-[-0.025em] text-foreground sm:text-5xl md:text-6xl lg:text-7xl">
          <span className="block">Think it. Sleep on it.</span>
          <span className="landing-headline-tail block">Eva gets it done.</span>
        </h1>

        {/* Subhead */}
        <p className="mt-5 max-w-xl text-pretty text-base text-muted-foreground sm:mt-6 sm:text-lg md:text-xl">
          {LANDING_HERO.lede}
        </p>

        {/* CTAs */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3 sm:mt-8">
          <SignUpButton mode="modal">
            <Button size="lg" className="rounded-full px-6">
              Get started
            </Button>
          </SignUpButton>
          <Button
            variant="outline"
            size="lg"
            className="rounded-full px-6"
            asChild
          >
            <a href={EVA_GITHUB_URL} target="_blank" rel="noreferrer">
              <IconBrandGithub className="size-4" />
              Star on GitHub
            </a>
          </Button>
        </div>
      </div>

      {/* Product preview — glass frame over the glow */}
      <div className="relative z-10 mx-auto mt-14 w-full max-w-5xl px-5 sm:mt-20 sm:px-8 lg:px-10">
        <div className="relative">
          {/* Glow behind preview */}
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-x-16 -top-10 bottom-1/4 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--accent)_18%,transparent),transparent)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(192,132,252,0.22),transparent)]"
          />

          {/* Glass frame */}
          <div className="relative rounded-3xl bg-[#26262666] p-1.5 shadow-[0_0_0_1px_rgba(255,255,255,0.07),0_40px_80px_rgba(0,0,0,0.65)] backdrop-blur-sm dark:bg-[#26262666]">
            <LandingTaskDetailMock />
          </div>
        </div>

        {/* Agent chips */}
        <div className="mt-10 flex flex-col items-center gap-4 sm:mt-12 sm:flex-row sm:justify-center sm:gap-6">
          <p className="text-xs text-muted-foreground">
            Bring the agent you already use
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-2">
            {LANDING_AGENTS.map((agent) => (
              <li
                key={agent}
                className="rounded-full bg-surface-secondary px-3 py-1 text-xs font-medium text-foreground"
              >
                {agent}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function LandingHeroCompact() {
  return (
    <section className="landing-atmosphere landing-grain relative px-5 py-20 text-center sm:px-8 sm:py-28">
      <h1 className="landing-hero-headline mx-auto max-w-3xl text-balance text-3xl font-semibold leading-[1.1] tracking-[-0.025em] text-foreground sm:text-4xl md:text-5xl">
        {LANDING_HERO.headline}
      </h1>
      <p className="mx-auto mt-4 max-w-lg text-pretty text-base text-muted-foreground">
        {LANDING_HERO.compactLede}
      </p>
    </section>
  );
}
