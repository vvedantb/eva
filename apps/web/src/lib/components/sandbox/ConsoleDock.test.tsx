import { afterEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import type { ConsoleDockApi } from "./useConsoleDock";

const page = new Window({ url: "https://eva.test" });
for (const key of Object.getOwnPropertyNames(page)) {
  if (key in globalThis && !/^(Event|MouseEvent|EventTarget|navigator)$/.test(key)) continue;
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: Reflect.get(page, key),
  });
}
Object.assign(globalThis, {
  window: globalThis,
  IS_REACT_ACT_ENVIRONMENT: true,
  addEventListener: page.addEventListener.bind(page),
  removeEventListener: page.removeEventListener.bind(page),
  dispatchEvent: page.dispatchEvent.bind(page),
});

const { act, useEffect } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ConsoleDock } = await import("./ConsoleDock");
const { useConsoleDock } = await import("./useConsoleDock");

const events: string[] = [];

function FakeTerminal({ visible }: { visible: boolean }) {
  useEffect(() => {
    events.push("connect");
    return () => {
      events.push("disconnect");
    };
  }, []);
  return <output>{visible ? "shown" : "hidden"}</output>;
}

function Dock() {
  const controller: ConsoleDockApi = useConsoleDock("session:test");
  return (
    <ConsoleDock
      controller={controller}
      preview={null}
      renderConsole={(visible) => <FakeTerminal visible={visible} />}
    />
  );
}

let unmount = () => {};
async function open() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => act(() => root.unmount());
  await act(async () => root.render(<Dock />));
  const toggle = () =>
    act(async () => host.querySelector("button")?.click());
  return { host, toggle };
}

afterEach(() => {
  unmount();
  localStorage.clear();
  events.length = 0;
});

test("the Console connects on the first expand and stays connected when collapsed", async () => {
  const { host, toggle } = await open();
  expect(events).toEqual([]);
  await toggle();
  expect(events).toEqual(["connect"]);
  await toggle();
  await toggle();
  expect(events).toEqual(["connect"]);
  expect(host.querySelector("output")?.textContent).toBe("shown");
});

test("a Console left expanded connects at once", async () => {
  localStorage.setItem(
    "eva:session:test:console",
    JSON.stringify({ expanded: true, previewPct: 60 }),
  );
  await open();
  expect(events).toEqual(["connect"]);
});
