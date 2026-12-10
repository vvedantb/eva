import { LandingCta } from "./LandingCta";
import { LandingFooter } from "./LandingFooter";
import { LandingMcp } from "./LandingMcp";
import { LandingOpenSource } from "./LandingOpenSource";
import { LandingPillarSection } from "./LandingPillarSection";
import { LandingPreview } from "./LandingPreview";
import { LandingSandbox } from "./LandingSandbox";
import { LandingWorkflow } from "./LandingWorkflow";
import { LANDING_PILLARS } from "./landingContent";

export { LandingFooter };

/**
 * Everything on the full landing page below the hero. Its own chunk: the live
 * demos pull in Markdown, KaTeX and Shiki, and the hero must not wait on them.
 * `LandingFooter` ships in this chunk so it never paints above the sections.
 */
export function LandingSections() {
  return (
    <>
      <LandingPreview />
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
