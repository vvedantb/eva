import { UpdateChecker } from "@vvedantb/native-ui/primitives";
import Constants from "expo-constants";
import { secureStoreStorage } from "@vvedantb/native-ui/theme";
import { openExternalUrl } from "@/openExternalUrl";

const UNRELEASED_VERSION = "0.1.0";
const RELEASES = {
  packageName: "com.projectvdotuk.eva",
  downloadUrl: (version: string) =>
    `https://github.com/vvedantb/eva/releases/download/eva-apk-${version}/eva-${version}-android.apk`,
};

export function UpdateDialog() {
  const version = Constants.expoConfig?.version;
  return (
    <UpdateChecker
      appName="Eva"
      currentVersion={version === UNRELEASED_VERSION ? null : version}
      vStore={RELEASES}
      storage={secureStoreStorage}
      storageKey="eva.updateDismissed"
      openUrl={openExternalUrl}
      description={(update) => `Eva ${update.version} is ready. Install it to keep the app working with the latest Eva.`}
    />
  );
}
