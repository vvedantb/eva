import { ConfirmDialog } from "@vvedantb/native-ui/primitives";
import * as Clipboard from "expo-clipboard";
import { crashDetails, dismissLastCrash, useLastCrash } from "@/logging/lastCrash";

export function LastCrashDialog() {
  const crash = useLastCrash();
  return (
    <ConfirmDialog
      open={crash !== null}
      title="Eva closed after an error"
      description={crash ? `${crash.name}: ${crash.message}` : undefined}
      cancelLabel="Dismiss"
      confirmLabel="Copy details"
      onCancel={dismissLastCrash}
      onConfirm={() => {
        if (crash) void Clipboard.setStringAsync(crashDetails(crash));
        dismissLastCrash();
      }}
    />
  );
}
