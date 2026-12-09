import type { ComponentType } from "react";
import {
  cn,
  ConvexIcon,
  FigmaIcon,
  LinearIcon,
  ProviderIcon,
  VercelIcon,
  type LogoProps,
} from "@vvedantb/ui";
import type { AIProvider } from "@eva/backend";

interface ProviderLogoProps {
  size?: number;
  className?: string;
}

function providerLogo(provider: AIProvider, label: string) {
  return function ProviderLogo({ size = 16, className }: ProviderLogoProps) {
    return (
      <ProviderIcon
        provider={provider}
        size={size}
        className={className}
        role="img"
        aria-label={label}
        aria-hidden={false}
      />
    );
  };
}

export const ClaudeLogo = providerLogo("claude", "Claude");
export const OpenAILogo = providerLogo("codex", "OpenAI");
export const CursorLogo = providerLogo("cursor", "Cursor");
export const OpenCodeLogo = providerLogo("opencode", "OpenCode");

function brandLogo(
  Icon: ComponentType<LogoProps>,
  label: string,
  toneClass?: string,
) {
  return function BrandLogo({ size = 16, className }: ProviderLogoProps) {
    return (
      <Icon size={size} title={label} className={cn(toneClass, className)} />
    );
  };
}

/** Monochrome (`currentColor`): black in light, white in dark. */
export const VercelLogo = brandLogo(
  VercelIcon,
  "Vercel",
  "text-black dark:text-white",
);
export const LinearLogo = brandLogo(LinearIcon, "Linear");
export const FigmaLogo = brandLogo(FigmaIcon, "Figma");
export const ConvexLogo = brandLogo(ConvexIcon, "Convex");

/** Paper's mark from paper.design. Monochrome, like Vercel. */
function PaperIcon({ size = 16, title, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 21 21"
      fill="currentColor"
      role="img"
      aria-label={title}
      className={className}
    >
      <path d="M3 0H21V13H13V3H3ZM0 3H3V13H13V21H0Z" />
    </svg>
  );
}

export const PaperLogo = brandLogo(
  PaperIcon,
  "Paper",
  "text-black dark:text-white",
);
