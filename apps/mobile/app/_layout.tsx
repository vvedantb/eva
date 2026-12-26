import "../global.css";
import { installUnhandledRejectionLogging } from "@/logging/unhandledRejections";
import { loadLastCrash, saveLastCrash } from "@/logging/lastCrash";

import { isClerkAPIResponseError, useAuth, useClerk } from "@clerk/expo";
import { InstrumentSans_400Regular } from "@expo-google-fonts/instrument-sans/400Regular";
import { InstrumentSans_500Medium } from "@expo-google-fonts/instrument-sans/500Medium";
import { InstrumentSans_600SemiBold } from "@expo-google-fonts/instrument-sans/600SemiBold";
import { AuthProviders } from "@vvedantb/native-ui/auth";
import { GestureHandlerProvider } from "@vvedantb/native-ui/gesture-handler";
import { KeyboardControllerProvider } from "@vvedantb/native-ui/keyboard-controller";
import { WindowLayerHost } from "@vvedantb/native-ui/primitives";
import { PasteInputProvider } from "@vvedantb/native-ui/paste-input";
import { NativeUiProvider } from "@vvedantb/native-ui/theme";
import { Toaster } from "@vvedantb/native-ui/toast";
import { isMaintenanceError } from "@eva/shared";
import { QueryCacheProvider } from "@eva/shared/queryCache";
import { getTokenThroughOutage } from "@eva/shared/tokenThroughOutage";
import { ConvexProvider } from "convex/react";
import { useFonts } from "expo-font";
import { type ErrorBoundaryProps, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { getConvexClient } from "@/convex/client";
import { loadEnvProfile, useEnvState } from "@/env/envStore";
import { BackToDefaultEnvironment } from "@/env/EnvironmentSwitcher";
import { tokenCacheFor } from "@/env/tokenCache";
import { AccentRepaint } from "@/settings/customTheme";
import { restoreThemeMode } from "@/settings/themeMode";
import {
  isClerkNativeApiEnabled,
  NATIVE_API_DISABLED_MESSAGE,
} from "@/ui/clerkNativeApi";
import { NEUTRAL_CLASS_VARS } from "@/ui/neutralClassVars";
import { MaintenanceGate, MaintenanceScreen, useMaintenanceMode } from "@/ui/MaintenanceScreen";
import { StartupFailure } from "@/ui/StartupFailure";
import { UpdateDialog } from "@/update/UpdateDialog";
import { LastCrashDialog } from "@/logging/LastCrashDialog";
import { useStackScreenOptions } from "@/ui/stackOptions";
import { navigationTheme, useScheme } from "@/ui/theme";

installUnhandledRejectionLogging(globalThis, { onFatal: saveLastCrash });
void loadLastCrash();

void restoreThemeMode();
void loadEnvProfile();

const accentRepaintLayout = ({ children }: { children: ReactNode }) => <AccentRepaint>{children}</AccentRepaint>;

function useConvexClerkAuth(): ReturnType<typeof useAuth> {
  const auth = useAuth();
  const clerk = useClerk();
  return {
    ...auth,
    getToken: (options = {}) => getTokenThroughOutage(clerk, options, isClerkAPIResponseError),
  };
}

const FONT_TIMEOUT_MS = 3_000;
const CLERK_TIMEOUT_MS = 15_000;

function useTimedOut(ms: number): boolean {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return timedOut;
}

function useCloseAfterProvidersUnmount(close: (() => void) | undefined) {
  useEffect(() => close?.(), [close]);
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const leave = <BackToDefaultEnvironment onSwitched={() => void retry()} />;
  return (
    <NativeUiProvider>
      {isMaintenanceError(error) ? (
        <ConvexProvider client={getConvexClient()}>
          <MaintenanceFallback onEnded={() => void retry()} footer={leave} />
        </ConvexProvider>
      ) : (
        <StartupFailure message={error.message} onRetry={() => void retry()} footer={leave} />
      )}
    </NativeUiProvider>
  );
}

function MaintenanceFallback({ onEnded, footer }: { onEnded: () => void; footer: ReactNode }) {
  const inMaintenance = useMaintenanceMode();
  useEffect(() => {
    if (inMaintenance === false) onEnded();
  }, [inMaintenance, onEnded]);
  return <MaintenanceScreen footer={footer} />;
}

function ClerkGate({ children }: { children: ReactNode }) {
  const { isLoaded } = useAuth();
  const timedOut = useTimedOut(CLERK_TIMEOUT_MS);
  const [nativeApiDisabled, setNativeApiDisabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void isClerkNativeApiEnabled().then((enabled) => {
      if (!cancelled && enabled === false) setNativeApiDisabled(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoaded) return children;
  if (nativeApiDisabled) {
    return <StartupFailure message={NATIVE_API_DISABLED_MESSAGE} footer={<BackToDefaultEnvironment />} />;
  }
  if (!timedOut) return null;
  return (
    <StartupFailure
      message="Sign-in did not load. Check your connection. If the problem stays, enable Configure → Native applications in the Clerk Dashboard for Eva, then install a new APK. Run `adb logcat -s ReactNativeJS` for the exact error."
      footer={<BackToDefaultEnvironment />}
    />
  );
}

export default function RootLayout() {
  const scheme = useScheme();
  const stackOptions = useStackScreenOptions();
  const fontsTimedOut = useTimedOut(FONT_TIMEOUT_MS);
  const [fontsLoaded, fontError] = useFonts({
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
  });
  const env = useEnvState();
  const closePrevious = env.kind === "loading" ? undefined : env.closePrevious;
  useCloseAfterProvidersUnmount(closePrevious);
  if (env.kind === "loading" || (!fontsLoaded && !fontError && !fontsTimedOut)) return null;
  const { profile } = env;

  return (
    <GestureHandlerRootView style={styles.root}>
      <View className="flex-1" style={scheme === "neutral" ? NEUTRAL_CLASS_VARS : undefined}>
        <KeyboardProvider>
          <KeyboardControllerProvider>
            <PasteInputProvider>
            <GestureHandlerProvider>
              <AuthProviders
                key={profile.id}
                loaded={false}
                publishableKey={profile.clerkPublishableKey}
                tokenCache={tokenCacheFor(profile.id)}
                convex={getConvexClient()}
                useAuth={useConvexClerkAuth}
              >
                <QueryCacheProvider key={profile.id}>
                <ThemeProvider value={navigationTheme(scheme)}>
                  <NativeUiProvider>
                    <MaintenanceGate>
                      <ClerkGate>
                        <WindowLayerHost>
                          <Stack screenOptions={stackOptions} screenLayout={accentRepaintLayout} />
                        </WindowLayerHost>
                      </ClerkGate>
                    </MaintenanceGate>
                    <UpdateDialog />
                    <LastCrashDialog />
                    <Toaster />
                    <StatusBar style={scheme === "light" ? "dark" : "light"} />
                  </NativeUiProvider>
                </ThemeProvider>
                </QueryCacheProvider>
              </AuthProviders>
            </GestureHandlerProvider>
            </PasteInputProvider>
          </KeyboardControllerProvider>
        </KeyboardProvider>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
