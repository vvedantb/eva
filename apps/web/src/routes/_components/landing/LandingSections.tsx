import { LandingCta } from "./LandingCta";
import { LandingFooter } from "./LandingFooter";
import { LandingMcp } from "./LandingMcp";
import { LandingOpenSource } from "./LandingOpenSource";
import { LandingPillarSection } from "./LandingPillarSection";
import { LandingSandbox } from "./LandingSandbox";
import { LandingWorkflow } from "./LandingWorkflow";
import { LANDING_PILLARS } from "./landingContent";

export { LandingFooter };

export function LandingSections() {
  return (
    <>
      <LandingWorkflow />

      {LANDING_PILLARS.map((pillar) => (
        <LandingPillarSection key={pillar.id} pillar={pillar} />
      ))}

      <LandingSandbox />
      <LandingMcp />
      <LandingOpenSource />
      <LandingCta />
    </>
  );
}
