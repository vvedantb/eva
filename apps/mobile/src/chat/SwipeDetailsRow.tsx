import { createContext, useContext, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";

/** How far a left swipe slides the transcript before it resists: room for "10:21 PM · 12m" and the model mark. */
const REVEAL_WIDTH = 120;
/** Past the reveal, and on a right drag, the rows move this share of the finger: a rubber band. */
const RESISTANCE = 0.2;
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
  if (x > 0) return x * RESISTANCE;
  if (x < -REVEAL_WIDTH) return -REVEAL_WIDTH + (x + REVEAL_WIDTH) * RESISTANCE;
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
  const pan = Gesture.Pan()
    .enabled(offset !== null)
    .activeOffsetX(-ACTIVE_OFFSET_X)
    .failOffsetX(ACTIVE_OFFSET_X)
    .failOffsetY([-FAIL_OFFSET_Y, FAIL_OFFSET_Y])
    .onStart(() => {
      cancelAnimation(x);
      start.set(x.get());
    })
    .onUpdate((event) => {
      x.set(follow(start.get() + event.translationX));
    })
    .onEnd((event) => {
      x.set(withSpring(0, { ...SNAP_BACK, velocity: event.velocityX }));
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
