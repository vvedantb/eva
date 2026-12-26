import { SignInButton } from "@clerk/react";
import { cn, Button, FloatingBar } from "@vvedantb/ui";
import { LandingBrand } from "./LandingBrand";
import { LandingHero } from "./LandingHero";
import { LandingUltraSilkBackdrop } from "./LandingUltraSilkBackdrop";
import { markLandingRoot } from "./markLandingRoot";
import { LANDING_PILLARS } from "./landingContent";
import { LANDING_CARD, LandingEyebrow } from "./LandingPrimitives";

export function LandingCompact() {
  return (
    <div
      id="top"
      ref={markLandingRoot}
      // design-check-ignore-next-line — Lutz Ultra Silk page base matches reference fade to #060606
      className="flex min-h-dvh flex-col bg-[#060606]"
    >
      <FloatingBar barClassName="justify-between gap-4 pl-5">
        <LandingBrand />
        <SignInButton mode="modal">
          <Button size="sm" className="rounded-full px-4">
            Sign in
          </Button>
        </SignInButton>
      </FloatingBar>

      <div className="relative -mt-[4.25rem] pt-[4.25rem] sm:-mt-[4.5rem] sm:pt-[4.5rem]">
        <LandingUltraSilkBackdrop />
        <div
          aria-hidden
          // design-check-ignore-next-line — fades the silk into the #060606 page base
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-b from-transparent to-[#060606]"
        />

        <div className="relative z-10">
          <LandingHero compact />
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-16 pt-4 sm:px-8 lg:px-10">
        <LandingEyebrow>How it works</LandingEyebrow>

        <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LANDING_PILLARS.map((pillar) => (
            <li key={pillar.id} className={cn(LANDING_CARD, "p-6")}>
              <div className="flex items-baseline gap-3">
                <span className="landing-display text-3xl font-medium tabular-nums text-foreground/20">
                  {pillar.step}
                </span>
                <span className="text-lg font-medium tracking-tight text-foreground">
                  {pillar.label}
                </span>
              </div>
              <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                {pillar.tagline}
              </p>
              <dl className="mt-6 space-y-4 border-t border-border/60 pt-5">
                {pillar.features.map((feature) => (
                  <div key={feature.name} className="text-2sm leading-snug">
                    <dt className="flex items-center gap-2 font-medium text-foreground">
                      <feature.icon
                        size={15}
                        className="shrink-0 text-muted-foreground"
                      />
                      {feature.name}
                    </dt>
                    <dd className="mt-1 pl-5.75 text-muted-foreground">
                      {feature.summary}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
