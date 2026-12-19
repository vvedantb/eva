import { useSyncExternalStore } from "react";

const ready = new EventTarget();
let loaded = false;
setTimeout(() => {
  loaded = true;
  ready.dispatchEvent(new Event("change"));
}, 25);
function subscribe(notify) {
  ready.addEventListener("change", notify);
  return () => ready.removeEventListener("change", notify);
}
export function useAuth() {
  const isLoaded = useSyncExternalStore(subscribe, () => loaded);
  return { isLoaded, isSignedIn: isLoaded, getToken: async () => "fixture" };
}
export const useStableAuth = useAuth;
export function RedirectToSignIn() { throw new Error("Unexpected sign-in"); }
export function ClerkProvider({ children }) { return children; }
