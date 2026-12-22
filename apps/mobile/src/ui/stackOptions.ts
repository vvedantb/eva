import { useReducedMotion } from "react-native-reanimated";

export function useStackScreenOptions(): { headerShown: false; animation: "default" | "fade" } {
  return { headerShown: false, animation: useReducedMotion() ? "fade" : "default" };
}
