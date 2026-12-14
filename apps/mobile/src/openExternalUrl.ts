import { Linking } from "react-native";

/** The one place that calls `Linking.openURL`: it reads `this`, so a detached `Linking.openURL` crashes on press. */
export function openExternalUrl(url: string): Promise<void> {
  return Linking.openURL(url);
}
