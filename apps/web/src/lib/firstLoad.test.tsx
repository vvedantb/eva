import { afterEach, expect, test } from "bun:test";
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
const { PageHeader } = await import("@/lib/components/PageHeader");
const { markNavigated } = await import("./firstLoad");

let unmount = () => {};
async function headerHtml() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => act(() => root.unmount());
  await act(async () => root.render(<PageHeader title="Inbox" />));
  return host.innerHTML;
}

afterEach(() => unmount());

test("a page header fades in after a navigation, never on the first load", async () => {
  expect(await headerHtml()).not.toMatch(/animate-in|opacity/);
  unmount();
  markNavigated();
  expect(await headerHtml()).toMatch(/animate-in|opacity/);
});
