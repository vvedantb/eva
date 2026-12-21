import { ExpoWebRoot } from "@vvedantb/native-ui/expo-web-root";
import type { ReactNode } from "react";

export default function Root({ children }: { children: ReactNode }) {
  return <ExpoWebRoot>{children}</ExpoWebRoot>;
}
