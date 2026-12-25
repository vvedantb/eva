import { SignInButton, SignUpButton } from "@clerk/react";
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
    // design-check-ignore-next-line — Lutz Ultra Silk hero base matches reference fade to #060606
    <section className="relative -mt-[4.25rem] overflow-x-clip pb-16 sm:-mt-[4.5rem] sm:pb-24 dark:bg-[#060606]">
      <LandingUltraSilkBackdrop />

      <div
        aria-hidden
        className="landing-atmosphere landing-grain pointer-events-none absolute inset-0 z-0 dark:hidden"
      />

      <div className="relative z-10 flex flex-col items-center px-5 pt-[calc(7rem+4.25rem)] text-center sm:px-8 sm:pt-[calc(8rem+4.5rem)] lg:px-10">
        <h1 className="landing-hero-headline max-w-4xl text-balance text-4xl text-foreground [text-shadow:0_2px_30px_rgba(0,0,0,0.4)] sm:text-5xl md:text-6xl lg:text-[4.5rem]">
          <span className="block">Think it. Sleep on it.</span>
          <span className="block">Eva gets it done.</span>
        </h1>

        <p className="mt-[18px] max-w-[720px] text-pretty text-base text-muted-foreground sm:text-lg md:text-[19px] md:leading-normal">
          {LANDING_HERO.lede}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <SignUpButton mode="modal">
            <Button size="lg" className="h-11 rounded-full px-6">
              Get started
            </Button>
          </SignUpButton>
          <Button
            variant="outline"
            size="lg"
            className="h-11 rounded-full px-6"
            asChild
          >
            <a href={EVA_GITHUB_URL} target="_blank" rel="noreferrer">
              <IconBrandGithub className="size-4" />
              Star on GitHub
            </a>
          </Button>
        </div>
      </div>

      <div className="relative z-10 mx-auto mt-12 w-full max-w-[1056px] px-5 sm:mt-14 sm:px-8 lg:px-10">
        <div className="relative">
          <div
            aria-hidden
            // design-check-ignore-next-line — Lutz silk under-glow rgba matches 02-eva.html
            className="pointer-events-none absolute -inset-x-16 -top-10 bottom-1/4 bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--accent)_18%,transparent),transparent)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(192,132,252,0.22),transparent)]"
          />

          {/* design-check-ignore-next-line — Lutz dark-glass frame radius/hex match 02-eva.html */}
          <div className="relative rounded-[24px] bg-card/60 p-1.5 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_40px_80px_rgba(0,0,0,0.12)] backdrop-blur-sm dark:bg-[#26262666] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.07),0_40px_80px_rgba(0,0,0,0.625)]">
            <LandingTaskDetailMock />
          </div>
        </div>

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
    <section className="relative px-5 py-20 text-center sm:px-8 sm:py-28">
      <h1 className="landing-hero-headline mx-auto max-w-3xl text-balance text-3xl text-foreground sm:text-4xl md:text-5xl">
        Think it. Sleep on it.
        <br />
        Eva gets it done.
      </h1>
      <p className="mx-auto mt-4 max-w-lg text-pretty text-base text-muted-foreground">
        {LANDING_HERO.compactLede}
      </p>
      <div className="mt-7 flex justify-center">
        <SignInButton mode="modal">
          <Button size="lg" className="rounded-full px-6">
            Sign in
          </Button>
        </SignInButton>
      </div>
    </section>
  );
}
