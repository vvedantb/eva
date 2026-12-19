import { useLocalStorage } from "usehooks-ts";

/**
 * The app last picked in a New session or New project dialog, so the next one
 * opens on it (the phone app's `rememberRepo`).
 */
export function useLastPickedApp() {
  const [appId, setAppId] = useLocalStorage<string | null>(
    "eva:last-picked-app:v1",
    null,
  );
  return { appId, remember: setAppId };
}
