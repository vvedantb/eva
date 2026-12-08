import { EVA_AURORA } from "@eva/shared/evaTheme";
import { useId, useState } from "react";
import { StyleSheet, View, type DimensionValue } from "react-native";
import { api } from "@eva/backend";
import { useQuery } from "convex/react";
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

type Pose = { shiftXPercentOfBlob: number; shiftYPercentOfBlob: number; scale: number };

type Blob = {
  tone: string;
  top: DimensionValue;
  left?: DimensionValue;
  right?: DimensionValue;
  duration: number;
  path: readonly [Pose, Pose, Pose];
};

const BLOBS: readonly Blob[] = [
  {
    tone: EVA_AURORA.blue,
    top: "0%",
    right: "-20%",
    duration: 7000,
    path: [
      { shiftXPercentOfBlob: 0, shiftYPercentOfBlob: 0, scale: 1 },
      { shiftXPercentOfBlob: -22, shiftYPercentOfBlob: 18, scale: 1.15 },
      { shiftXPercentOfBlob: -8, shiftYPercentOfBlob: 30, scale: 0.9 },
    ],
  },
  {
    tone: EVA_AURORA.purple,
    top: "22%",
    left: "-25%",
    duration: 7000,
    path: [
      { shiftXPercentOfBlob: 0, shiftYPercentOfBlob: 0, scale: 1.1 },
      { shiftXPercentOfBlob: 25, shiftYPercentOfBlob: -15, scale: 0.9 },
      { shiftXPercentOfBlob: 12, shiftYPercentOfBlob: 20, scale: 1.05 },
    ],
  },
  {
    tone: EVA_AURORA.teal,
    top: "58%",
    right: "-15%",
    duration: 9000,
    path: [
      { shiftXPercentOfBlob: -20, shiftYPercentOfBlob: 0, scale: 0.95 },
      { shiftXPercentOfBlob: 15, shiftYPercentOfBlob: 12, scale: 1.2 },
      { shiftXPercentOfBlob: 5, shiftYPercentOfBlob: -10, scale: 1 },
    ],
  },
];

const BLOB_WIDTH_SHARE_OF_SCREEN = 0.75;

/**
 * The web new session composer's aurora (`eva-blob`): Eva's blue, purple and
 * teal as soft blobs behind the page, each drifting on the web's path and
 * pace, back and forth; its tone at 22% fading out. Placed for a tall phone
 * screen so all three show (blue top right, purple left, teal low right), each
 * 75% of the width. As the web, only "Disable page animations" (the
 * `disablePageMotion` flag) stills them; the system Reduce Motion does not.
 */
export function EvaAurora() {
  const [width, setWidth] = useState(0);
  const still = useQuery(api.auth.getExperimentalFlags, {})?.disablePageMotion === true;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? BLOBS.map((blob) => <AuroraBlob key={`${blob.tone}-${String(still)}`} blob={blob} size={width * BLOB_WIDTH_SHARE_OF_SCREEN} still={still} />) : null}
    </View>
  );
}

function AuroraBlob({ blob, size, still }: { blob: Blob; size: number; still: boolean }) {
  const gradientId = `aurora${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const progress = useSharedValue(0);
  const [started, setStarted] = useState(false);
  const [from, middle, to] = blob.path;
  const style = useAnimatedStyle(() => {
    const at = progress.get();
    const steps = [0, 0.5, 1];
    return {
      transform: [
        { translateX: (interpolate(at, steps, [from.shiftXPercentOfBlob, middle.shiftXPercentOfBlob, to.shiftXPercentOfBlob]) / 100) * size },
        { translateY: (interpolate(at, steps, [from.shiftYPercentOfBlob, middle.shiftYPercentOfBlob, to.shiftYPercentOfBlob]) / 100) * size },
        { scale: interpolate(at, steps, [from.scale, middle.scale, to.scale]) },
      ],
    };
  });
  const start = () => {
    if (started || still) return;
    setStarted(true);
    progress.set(
      withRepeat(
        withTiming(1, { duration: blob.duration, easing: Easing.inOut(Easing.ease), reduceMotion: ReduceMotion.Never }),
        -1,
        true,
        undefined,
        ReduceMotion.Never,
      ),
    );
  };
  return (
    <Animated.View
      onLayout={start}
      style={[
        { position: "absolute", top: blob.top, left: blob.left, right: blob.right, width: size, height: size },
        style,
      ]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={blob.tone} stopOpacity={EVA_AURORA.centreOpacity} />
            <Stop offset="1" stopColor={blob.tone} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}
