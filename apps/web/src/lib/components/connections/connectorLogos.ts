import type { ConnectorProviderId } from "@eva/shared/connectorStatus";
import {
  FigmaLogo,
  LinearLogo,
  PaperLogo,
  PostHogLogo,
  SentryLogo,
} from "@/lib/components/ui/providerLogos";

export const CONNECTOR_LOGOS: Record<ConnectorProviderId, typeof LinearLogo> = {
  linear: LinearLogo,
  figma: FigmaLogo,
  paper: PaperLogo,
  sentry: SentryLogo,
  posthog: PostHogLogo,
};
