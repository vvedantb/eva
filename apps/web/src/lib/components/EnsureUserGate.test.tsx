import { afterEach, expect, mock, test } from "bun:test";
import { Window } from "happy-dom";

const page = new Window({ url: "https://eva.test" });
for (const key of Object.getOwnPropertyNames(page)) {
  if (key in globalThis && !/^(Event|MouseEvent|EventTarget|navigator)$/.test(key)) continue;
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: Reflect.get(page, key),
  });
}
Object.assign(globalThis, { window: globalThis, IS_REACT_ACT_ENVIRONMENT: true });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { EnsureUserGate } = await import("./EnsureUserGate");

let unmount = () => {};
async function renderGate(state: {
  isAuthenticated: boolean;
  isReady: boolean;
  failed: boolean;
}) {
  const retry = mock(() => {});
  const mounted = mock(() => {});
  function Probe() {
    mounted();
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  await act(async () =>
    root.render(
      <EnsureUserGate {...state} retry={retry}>
        <Probe />
      </EnsureUserGate>,
    ),
  );
  return { host, mounted, retry };
}

afterEach(() => unmount());

test("signed out renders children immediately", async () => {
  const { mounted } = await renderGate({ isAuthenticated: false, isReady: false, failed: false });
  expect(mounted).toHaveBeenCalled();
});

test("signed in without a user row holds children back", async () => {
  const { host, mounted } = await renderGate({ isAuthenticated: true, isReady: false, failed: false });
  expect(mounted).not.toHaveBeenCalled();
  expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
});

test("signed in with a user row renders children", async () => {
  const { mounted } = await renderGate({ isAuthenticated: true, isReady: true, failed: false });
  expect(mounted).toHaveBeenCalled();
});

test("a failed set-up offers a retry and keeps children back", async () => {
  const { host, mounted, retry } = await renderGate({ isAuthenticated: true, isReady: false, failed: true });
  expect(mounted).not.toHaveBeenCalled();
  await act(async () => host.querySelector("button")?.click());
  expect(retry).toHaveBeenCalledTimes(1);
});
