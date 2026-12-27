import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconDeviceLaptop } from "@vvedantb/native-ui/icons";
import { useState, type ReactNode } from "react";
import { Image, View } from "react-native";
import { SvgUri } from "react-native-svg";
import { useScheme } from "@/ui/theme";

const ROUNDED_MD = 14;

type RepoLogoProps = {
  logoUrl: string | null | undefined;
  computerId?: string;
  size: number;
  bordered?: boolean;
  fallback?: ReactNode;
};

/** The logo of an app. A computer has no app, so it shows as a laptop. */
export function RepoLogo({ logoUrl, computerId, ...props }: RepoLogoProps) {
  const theme = EVA_THEME[useScheme()];
  if (computerId !== undefined) return <IconDeviceLaptop size={props.size} color={theme.mutedForeground} />;
  if (!logoUrl) return props.fallback ?? null;
  return <LoadedRepoLogo key={logoUrl} logoUrl={logoUrl} {...props} />;
}

type Renderer = "image" | "svgAfterImageFailed" | "failed";

function LoadedRepoLogo({ logoUrl, size, bordered = true, fallback = null }: RepoLogoProps & { logoUrl: string }) {
  const scheme = useScheme();
  const [renderer, setRenderer] = useState<Renderer>("image");
  if (renderer === "failed") return fallback;
  const frame = {
    width: size,
    height: size,
    borderRadius: Math.min(ROUNDED_MD, size / 2),
    borderWidth: bordered ? 1 : 0,
    borderColor: EVA_THEME[scheme].border,
  };
  if (renderer === "svgAfterImageFailed") {
    return (
      <View style={[frame, { overflow: "hidden" }]}>
        <SvgUri uri={logoUrl} width="100%" height="100%" onError={() => setRenderer("failed")} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: logoUrl }}
      accessibilityIgnoresInvertColors
      resizeMode="cover"
      style={frame}
      onError={() => setRenderer("svgAfterImageFailed")}
    />
  );
}
