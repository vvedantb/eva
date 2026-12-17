import { EVA_THEME } from "@eva/shared/evaTheme";
import { EVA_DISC_STAR_TRANSFORM, EVA_STAR_PATH } from "@eva/shared/evaMark";
import Svg, { Circle, G, Path } from "react-native-svg";
import { useScheme } from "@/ui/theme";

/** Manager Ave's mark, as the web `AveMark` at rest: Eva's star on a card disc. */
export function AveMark({ size = 20 }: { size?: number }) {
  const { card, foreground } = EVA_THEME[useScheme()];
  return (
    <Svg viewBox="0 0 512 512" width={size} height={size}>
      <Circle cx={256} cy={256} r={256} fill={card} />
      <G transform={EVA_DISC_STAR_TRANSFORM}>
        <Path d={EVA_STAR_PATH} fill={foreground} />
      </G>
    </Svg>
  );
}
