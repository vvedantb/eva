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
const getToken = async () => "fixture";
const clerk = {
  session: { id: "fixture", status: "active", expireAt: new Date(Date.now() + 86_400_000), getToken },
};
export function useAuth() {
  const isLoaded = useSyncExternalStore(subscribe, () => loaded);
  return { isLoaded, isSignedIn: isLoaded, getToken };
}
export const useStableAuth = useAuth;
export const useClerk = () => clerk;
export const isClerkAPIResponseError = () => false;
export function RedirectToSignIn() { throw new Error("Unexpected sign-in"); }
export function lazyClerkUI() { return class FixtureUI {}; }
export function ClerkProvider({ children, ui }) {
  if (typeof ui?.ClerkUI !== "function") throw new Error("Missing deferred Clerk UI");
  return children;
}
