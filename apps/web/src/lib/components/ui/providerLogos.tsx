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

export const VercelLogo = brandLogo(
  VercelIcon,
  "Vercel",
  "text-black dark:text-white",
);
export const LinearLogo = brandLogo(LinearIcon, "Linear");
export const FigmaLogo = brandLogo(FigmaIcon, "Figma");
export const ConvexLogo = brandLogo(ConvexIcon, "Convex");

function monochromePathLogo(label: string, viewBox: string, path: string) {
  function PathIcon({ size = 16, title, className }: LogoProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={viewBox}
        fill="currentColor"
        role="img"
        aria-label={title}
        className={className}
      >
        <path d={path} />
      </svg>
    );
  }
  return brandLogo(PathIcon, label, "text-black dark:text-white");
}

export const PaperLogo = monochromePathLogo(
  "Paper",
  "0 0 21 21",
  "M3 0H21V13H13V3H3ZM0 3H3V13H13V21H0Z",
);
export const SentryLogo = monochromePathLogo(
  "Sentry",
  "0 0 24 24",
  "M13.91 2.505c-.873-1.448-2.972-1.448-3.844 0L6.904 7.92a15.478 15.478 0 0 1 8.53 12.811h-2.221A13.301 13.301 0 0 0 5.784 9.814l-2.926 5.06a7.65 7.65 0 0 1 4.435 5.848H2.194a.365.365 0 0 1-.298-.534l1.413-2.402a5.16 5.16 0 0 0-1.614-.913L.296 19.275a2.182 2.182 0 0 0 .812 2.999 2.24 2.24 0 0 0 1.086.288h6.983a9.322 9.322 0 0 0-3.845-8.318l1.11-1.922a11.47 11.47 0 0 1 4.95 10.24h5.915a17.242 17.242 0 0 0-7.885-15.28l2.244-3.845a.37.37 0 0 1 .504-.13c.255.14 9.75 16.708 9.928 16.9a.365.365 0 0 1-.327.543h-2.287c.029.612.029 1.223 0 1.831h2.297a2.206 2.206 0 0 0 1.922-3.31z",
);
export const PostHogLogo = monochromePathLogo(
  "PostHog",
  "0 0 24 24",
  "M9.854 14.5 5 9.647.854 5.5A.5.5 0 0 0 0 5.854V8.44a.5.5 0 0 0 .146.353L5 13.647l.147.146L9.854 18.5l.146.147v-.049c.065.03.134.049.207.049h2.586a.5.5 0 0 0 .353-.854L9.854 14.5zm0-5-4-4a.487.487 0 0 0-.409-.144.515.515 0 0 0-.356.21.493.493 0 0 0-.089.288V8.44a.5.5 0 0 0 .147.353l9 9a.5.5 0 0 0 .853-.354v-2.585a.5.5 0 0 0-.146-.354l-5-5zm1-4a.5.5 0 0 0-.854.354V8.44a.5.5 0 0 0 .147.353l4 4a.5.5 0 0 0 .853-.354V9.854a.5.5 0 0 0-.146-.354l-4-4zm12.647 11.515a3.863 3.863 0 0 1-2.232-1.1l-4.708-4.707a.5.5 0 0 0-.854.354v6.585a.5.5 0 0 0 .5.5H23.5a.5.5 0 0 0 .5-.5v-.6c0-.276-.225-.497-.499-.532zm-5.394.032a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6zM.854 15.5a.5.5 0 0 0-.854.354v2.293a.5.5 0 0 0 .5.5h2.293c.222 0 .39-.135.462-.309a.493.493 0 0 0-.109-.545L.854 15.501zM5 14.647.854 10.5a.5.5 0 0 0-.854.353v2.586a.5.5 0 0 0 .146.353L4.854 18.5l.146.147h2.793a.5.5 0 0 0 .353-.854L5 14.647z",
);
export const SupabaseLogo = monochromePathLogo(
  "Supabase",
  "0 0 24 24",
  "M11.9 1.036c-.015-.986-1.26-1.41-1.874-.637L.764 12.05C-.33 13.427.65 15.455 2.409 15.455h9.579l.113 7.51c.014.985 1.259 1.408 1.873.636l9.262-11.653c1.093-1.375.113-3.403-1.645-3.403h-9.642z",
);
export const AxiomLogo = monochromePathLogo(
  "Axiom",
  "159 147 690 690",
  "M824.254 600.748L685.619 369.206C679.261 358.564 663.596 349.857 650.804 349.857H564.253C544.135 349.857 535.889 336.179 545.922 319.461L593.387 240.396C597.154 234.121 597.145 226.397 593.368 220.128C589.588 213.86 582.609 210 575.057 210H454.315C441.524 210 425.825 218.687 419.426 229.305L184.803 618.579C178.402 629.196 178.399 646.573 184.794 657.194L245.164 757.459C255.223 774.164 271.719 774.183 281.821 757.501L328.992 679.608C339.096 662.925 355.589 662.945 365.649 679.65L408.415 750.677C414.809 761.298 430.506 769.986 443.296 769.986H722.306C735.091 769.986 750.791 761.298 757.185 750.677L824.184 639.408C830.578 628.788 830.609 611.391 824.254 600.748ZM637.025 589.604C647.021 606.343 638.741 620.04 618.623 620.04H401.6C381.483 620.04 373.252 606.371 383.312 589.666L491.907 409.311C501.966 392.606 518.425 392.606 528.484 409.312L637.025 589.604Z",
);
export const GitHubLogo = monochromePathLogo(
  "GitHub",
  "0 0 24 24",
  "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
);
