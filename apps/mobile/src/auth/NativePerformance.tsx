import { api } from "@eva/backend";
import { percentiles } from "@eva/shared/performanceMetrics";
import { useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { AppState, Platform, View } from "react-native";

const boot = performance.now();
const benchmark = process.env.EXPO_PUBLIC_EVA_BENCH === "1";
const sample = benchmark || (!__DEV__ && Math.random() < 0.1);
let measured = false;

export function NativePerformance() {
  const collect = useMutation(api.performanceMetrics.collect);
  const [result, setResult] = useState<string>();
  useEffect(() => {
    if (!sample || measured || (Platform.OS !== "android" && Platform.OS !== "ios")) return;
    const native = Platform.OS;
    const frames: number[] = [];
    let previous = 0;
    let ready = 0;
    let frame = requestAnimationFrame(tick);
    function tick(now: number) {
      if (AppState.currentState === "background") return;
      if (!previous) ready = performance.now() - boot;
      else frames.push(now - previous);
      previous = now;
      if (frames.length < 120) {
        frame = requestAnimationFrame(tick);
        return;
      }
      measured = true;
      const p95 = percentiles(frames)?.p95 ?? 0;
      const slow = frames.filter(ms => ms > 34).length;
      if (benchmark) {
        setResult(ready <= 8000 && slow <= 12 && p95 <= 50 ? "eva-perf-pass" : "eva-perf-fail");
        console.info("Eva native performance", { native, ready, slow, p95 });
        return;
      }
      void collect({ native, compact: true, samples: [
        { name: "nativeReady", value: ready },
        { name: "nativeSlowFrames", value: slow },
        { name: "nativeFrameP95", value: p95 },
      ] }).catch(() => {});
    }
    return () => cancelAnimationFrame(frame);
  }, [collect]);
  return result ? <View testID={result} accessible accessibilityLabel={result} pointerEvents="none"
    style={{ position: "absolute", width: 2, height: 2 }} /> : null;
}
