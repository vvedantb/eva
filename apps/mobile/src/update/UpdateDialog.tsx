import { UpdateChecker } from "@vvedantb/native-ui/primitives";
import Constants from "expo-constants";
import { secureStoreStorage } from "@vvedantb/native-ui/theme";
import { openExternalUrl } from "@/openExternalUrl";

const UNRELEASED_VERSION = "0.1.0";
const PACKAGE_NAME = "com.projectvdotuk.eva";
const V_STORE_UPDATE_URL = `com.projectvdotuk.vstore.update://app/${PACKAGE_NAME}`;
const RELEASES = {
  packageName: PACKAGE_NAME,
  downloadUrl: (version: string) =>
    `https://github.com/vvedantb/eva/releases/download/eva-apk-${version}/eva-${version}-android.apk`,
};

/** V Store installs the update over Eva and reopens it. Without V Store the link fails, so the browser downloads the APK. */
function installUpdate(apkUrl: string): Promise<void> {
  return openExternalUrl(V_STORE_UPDATE_URL).catch(() => openExternalUrl(apkUrl));
}

export function UpdateDialog() {
  const version = Constants.expoConfig?.version;
  return (
    <UpdateChecker
      appName="Eva"
      currentVersion={version === UNRELEASED_VERSION ? null : version}
      vStore={RELEASES}
      showVStore={false}
      downloadLabel="Update"
      storage={secureStoreStorage}
      storageKey="eva.updateDismissed"
      openUrl={installUpdate}
      description={(update) => `Eva ${update.version} is ready. Install it to keep the app working with the latest Eva.`}
    />
  );
}
