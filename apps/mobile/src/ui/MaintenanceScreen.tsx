import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useConvex } from "convex/react";
import { type ReactNode, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { BackToDefaultEnvironment } from "@/env/EnvironmentSwitcher";
import { useScheme } from "@/ui/theme";

/**
 * True while the backend is in maintenance mode (`MAINTENANCE`, see
 * `convex/maintenance.ts`); `undefined` while loading or when the status
 * query fails. Not `useQuery`, which throws on a failed query: a backend
 * without `maintenance:status` (older than this app) would otherwise take the
 * whole app down with it. The query needs no sign-in.
 */
export function useMaintenanceMode(): boolean | undefined {
  const watch = useConvex().watchQuery(api.maintenance.status, {});
  return useSyncExternalStore(
    (onChange) => watch.onUpdate(onChange),
    () => {
      try {
        return watch.localQueryResult();
      } catch {
        return undefined;
      }
    },
  );
}

export function MaintenanceGate({ children }: { children: ReactNode }) {
  return useMaintenanceMode() === true ? <MaintenanceScreen footer={<BackToDefaultEnvironment />} /> : children;
}

export function MaintenanceScreen({ footer }: { footer?: ReactNode }) {
  const scheme = useScheme();
  return (
    <View
      className="flex-1 items-center justify-center p-4"
      style={{ backgroundColor: EVA_THEME[scheme].background }}
      accessibilityRole="alert"
    >
      <View className="w-full max-w-md rounded-lg p-6" style={{ backgroundColor: EVA_THEME[scheme].card }}>
        <Text
          className="font-instrument-sans-medium text-center text-lg"
          style={{ color: EVA_THEME[scheme].foreground, fontWeight: "500" }}
        >
          Eva is down for maintenance
        </Text>
        <Text className="font-instrument-sans mt-2 text-center text-sm" style={{ color: EVA_THEME[scheme].mutedForeground }}>
          We are updating Eva. The app comes back on its own when we are done.
        </Text>
      </View>
      {footer}
    </View>
  );
}
