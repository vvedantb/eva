import type { ConnectorProviderId } from "@eva/shared/connectorStatus";
import {
  AxiomLogo,
  ConvexLogo,
  FigmaLogo,
  GitHubLogo,
  LinearLogo,
  PaperLogo,
  PostHogLogo,
  SentryLogo,
  SupabaseLogo,
  VercelLogo,
} from "@/lib/components/ui/providerLogos";

export const CONNECTOR_LOGOS: Record<ConnectorProviderId, typeof LinearLogo> = {
  linear: LinearLogo,
  figma: FigmaLogo,
  paper: PaperLogo,
  sentry: SentryLogo,
  posthog: PostHogLogo,
  vercel: VercelLogo,
  axiom: AxiomLogo,
  supabase: SupabaseLogo,
  github: GitHubLogo,
  convex: ConvexLogo,
};
