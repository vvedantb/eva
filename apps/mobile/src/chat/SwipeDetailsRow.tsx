import { createContext, useContext, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";

const REVEAL_WIDTH = 120;
const RUBBER_BAND_SHARE = 0.2;
const ACTIVE_OFFSET_X = 12;
const FAIL_OFFSET_Y = 10;
const SNAP_BACK = { duration: 300, dampingRatio: 1, reduceMotion: ReduceMotion.System } as const;

const SwipeOffsetContext = createContext<SharedValue<number> | null>(null);

/**
 * One transcript's swipe offset. Every `SwipeDetailsRow` under it slides
 * together, as in iMessage, whichever row the finger is on.
 */
export function SwipeDetailsProvider({ children }: { children: ReactNode }) {
  const offset = useSharedValue(0);
  return <SwipeOffsetContext.Provider value={offset}>{children}</SwipeOffsetContext.Provider>;
}

function follow(x: number) {
  "worklet";
  if (x > 0) return x * RUBBER_BAND_SHARE;
  if (x < -REVEAL_WIDTH) return -REVEAL_WIDTH + (x + REVEAL_WIDTH) * RUBBER_BAND_SHARE;
  return x;
}

/**
 * A transcript row on the phone. A left swipe anywhere on the transcript
 * slides it 1:1 with the finger and shows `details` (the message's time and
 * model) past the right edge; on release it springs back. A mostly vertical
 * move fails the swipe, so the list scrolls. Rows without `details` (system
 * lines) still slide, so the transcript moves as one. The phone-only stand-in
 * for the web footer under each message.
 */
export function SwipeDetailsRow({
  details,
  className,
  style,
  children,
}: {
  details?: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const offset = useContext(SwipeOffsetContext);
  const fallback = useSharedValue(0);
  const x = offset ?? fallback;
  const start = useSharedValue(0);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const pan = usePanGesture({
    enabled: offset !== null,
    activeOffsetX: -ACTIVE_OFFSET_X,
    failOffsetX: ACTIVE_OFFSET_X,
    failOffsetY: [-FAIL_OFFSET_Y, FAIL_OFFSET_Y],
    onActivate: () => {
      "worklet";
      cancelAnimation(x);
      start.set(x.get());
    },
    onUpdate: (event) => {
      "worklet";
      x.set(follow(start.get() + event.translationX));
    },
    onDeactivate: (event) => {
      "worklet";
      x.set(withSpring(0, { ...SNAP_BACK, velocity: event.velocityX }));
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={slide}>
        <View className={className} style={style}>
          {children}
        </View>
        {details ? (
          <View pointerEvents="none" className="absolute bottom-0 pr-3" style={{ right: -REVEAL_WIDTH }}>
            {details}
          </View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}
