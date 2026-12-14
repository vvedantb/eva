import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  EVA_DISC_STAR_BOTTOM_POINTS,
  EVA_DISC_STAR_SCALE,
  EVA_DISC_STAR_TOP_POINTS,
  EVA_MARK_BLUE,
  EVA_MARK_PURPLE,
} from "@eva/shared/evaMark";
import Svg, { Circle, G, Polygon } from "react-native-svg";
import { useScheme } from "@/ui/theme";

/** Manager Ave's mark, as the web `AveMark` at rest: Eva's two-tone star, enlarged on a card disc. */
export function AveMark({ size = 20 }: { size?: number }) {
  const card = EVA_THEME[useScheme()].card;
  return (
    <Svg viewBox="0 0 512 512" width={size} height={size}>
      <Circle cx={256} cy={256} r={256} fill={card} />
      <G transform={`translate(256 256) scale(${EVA_DISC_STAR_SCALE}) translate(-256 -256)`}>
        <Polygon points={EVA_DISC_STAR_TOP_POINTS} fill={EVA_MARK_PURPLE} />
        <Polygon points={EVA_DISC_STAR_BOTTOM_POINTS} fill={EVA_MARK_BLUE} />
      </G>
    </Svg>
  );
}
