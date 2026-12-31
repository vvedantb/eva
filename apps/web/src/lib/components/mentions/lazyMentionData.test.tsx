import { afterEach, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import type { Id } from "@eva/backend";
import type { MentionItem } from "@eva/shared";
import type { Watch } from "convex/react";
import {
  getFunctionName,
  type FunctionReference,
  type FunctionReference_future,
  type ArgsAndOptions,
  type FunctionReturnType,
  type OptionalRestArgs,
} from "convex/server";
import { Window } from "happy-dom";
import type { ReactNode } from "react";
import { z } from "zod";

const page = new Window({ url: "https://eva.test" });
for (const key of Object.getOwnPropertyNames(page)) {
  if (key in globalThis && !/^(Event|KeyboardEvent|MouseEvent|EventTarget|navigator)$/.test(key)) continue;
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: Reflect.get(page, key) });
}
Object.assign(globalThis, { window: globalThis, IS_REACT_ACT_ENVIRONMENT: true });

Object.assign(page.Element.prototype, {
  animate: () => ({ cancel() {}, pause() {}, play() {} }),
});
mock.module("@eva/shared/user-initials", () => ({
  UserInitials: () => null,
  UserProfileHoverCardBody: () => null,
}));

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { ConvexProvider, ConvexReactClient } = await import("convex/react");
const { ConvexQueryCacheProvider } = await import("convex-helpers/react/cache/provider");
const { PromptInput, PromptInputProvider } = await import("@vvedantb/ui");
const { ComposerPlusMenu } = await import("@/lib/components/chat/_components/ComposerPlusMenu");
const { renderEmbedMentionInput } = await import("@/previewCommentsEmbed/EmbedMentionInput");
const { PeopleMentionInput } = await import("./PeopleMentionInput");
const { useMentionComposer } = await import("../../../../../mobile/src/chat/useMentionComposer");

type Row = { id: string; label: string; badge: string; kind: "document" };
const row = (label: string): Row => ({ id: `id_${label}`, label, badge: "Document", kind: "document" });

function served<T>(value: object | undefined): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- The stub server answers typed queries with fixture rows.
  return value as T;
}
const repo = (id: string) => z.custom<Id<"githubRepos">>().parse(id);

class StubClient extends ConvexReactClient {
  readonly calls: string[] = [];
  answer: (rows: Row[]) => Promise<void> = async () => {};
  fail: () => Promise<void> = async () => {};

  constructor() {
    super("https://stub.invalid");
  }

  override watchQuery<Query extends FunctionReference<"query"> | FunctionReference_future<"query">>(
    query: Query,
    ..._args: ArgsAndOptions<Query, object>
  ): Watch<FunctionReturnType<Query>> {
    const people = getFunctionName(query) === "teamMembers:listForRepo";
    return {
      onUpdate: () => () => {},
      localQueryResult: () => served(people ? MEMBERS : undefined),
      journal: () => undefined,
    };
  }

  override query<Query extends FunctionReference<"query"> | FunctionReference_future<"query">>(
    query: Query,
    ..._args: OptionalRestArgs<Query>
  ): Promise<FunctionReturnType<Query>> {
    this.calls.push(getFunctionName(query));
    return new Promise((resolve, reject) => {
      this.answer = (rows) => act(async () => resolve(served(rows)));
      this.fail = () => act(async () => reject(new Error("refused")));
    });
  }
}
const MEMBERS = [{ _id: "user_mia", fullName: "Mia" }];

let client: InstanceType<typeof StubClient>;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  document.body.innerHTML = "<main></main>";
  client = new StubClient();
  const main = document.querySelector("main");
  if (main) root = createRoot(main);
});
afterEach(async () => {
  await act(async () => root.unmount());
  setSystemTime();
});

const show = (node: ReactNode) =>
  act(async () => {
    root.render(
      <ConvexProvider client={client}>
        <ConvexQueryCacheProvider>{node}</ConvexQueryCacheProvider>
      </ConvexProvider>,
    );
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
const press = (target: Element | null, key: string) =>
  act(async () => {
    target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
const text = () => document.body.textContent ?? "";
const spinner = () => document.querySelector('[role="status"][aria-label="Loading"]');
const options = () => [...document.querySelectorAll('[role="option"]')].map((el) => el.textContent ?? "");

test("a comment box loads # rows on the first #, not on mount or typing", async () => {
  const sent: string[] = [];
  const box = (value: string) => (
    <PeopleMentionInput
      repoId={repo("web")}
      value={value}
      onValueChange={() => {}}
      onEnterSubmit={() => sent.push(value)}
      data={{ onChipClick: () => {}, renderHoverCard: () => null }}
    />
  );
  await show(box(""));
  await show(box("hello @"));
  expect(options()[0]).toContain("Mia");
  expect(client.calls).toEqual([]);

  await show(box("hello #"));
  expect(client.calls).toEqual(["mentions:listData"]);
  expect(spinner()).not.toBeNull();
  expect(text()).not.toContain("No matches.");
  await press(document.querySelector('[role="combobox"]'), "Enter");
  expect(sent).toEqual([]);

  await client.answer([row("Zebra"), row("Apple")]);
  expect(spinner()).toBeNull();
  expect(options().map((label) => /Zebra|Apple/.exec(label)?.[0])).toEqual(["Apple", "Zebra"]);
});

test("the preview embed opens # and says No matches only once loaded", async () => {
  const box = (value: string) =>
    renderEmbedMentionInput({ repoId: repo("embed"), value, onValueChange: () => {} });
  await show(box("see"));
  expect(client.calls).toEqual([]);
  await show(box("see #ab"));
  expect(spinner()).not.toBeNull();
  await act(() => new Promise((resolve) => setTimeout(resolve, 250)));
  expect(client.calls).toEqual(["mentions:listData"]);
  await client.answer([]);
  expect(text()).toContain("No matches.");
});

test("the plus menu loads data when it opens and shows people meanwhile", async () => {
  await show(
    <PromptInputProvider>
      <PromptInput onSubmit={() => {}}>
        <ComposerPlusMenu
          inserts={{ repoId: repo("plus"), skillItems: [], mentionRef: { current: null } }}
        />
      </PromptInput>
    </PromptInputProvider>,
  );
  expect(client.calls).toEqual([]);
  await press(document.querySelector('[aria-haspopup="menu"]'), "Enter");
  expect(client.calls).toEqual(["mentions:listData"]);
  const data = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === "Data");
  await press(data ?? null, "ArrowRight");
  expect(text()).toContain("Mia");
  expect(spinner()).not.toBeNull();
  expect(text()).not.toMatch(/No data to mention|No matching data/);
  await client.answer([row("Zebra"), row("Apple")]);
  expect(spinner()).toBeNull();
  expect(text()).toMatch(/Apple.*Mia.*Zebra/);
});

test("the phone composer loads # rows on the first #", async () => {
  let composer: ReturnType<typeof useMentionComposer> | undefined;
  const extra: MentionItem[] = [];
  function Phone() {
    composer = useMentionComposer(repo("phone"), undefined, undefined, extra);
    return null;
  }
  await show(<Phone />);
  await act(async () => composer?.setText("hello"));
  expect(client.calls).toEqual([]);
  await act(async () => composer?.setText("hello #"));
  expect(client.calls).toEqual(["mentions:listData"]);
  expect(composer?.menu).toMatchObject({ loading: true, rows: [] });
  await client.answer([row("Zebra"), row("Apple")]);
  expect(composer?.menu?.loading).toBe(false);
  expect(composer?.menu?.rows.map((item) => item.label)).toEqual(["Apple", "Zebra"]);
});

test("a failed load says No matches once, and a later # loads again with a spinner", async () => {
  const box = (value: string) =>
    renderEmbedMentionInput({ repoId: repo("failing"), value, onValueChange: () => {} });
  await show(box("#"));
  expect(spinner()).not.toBeNull();
  await client.fail();
  expect(spinner()).toBeNull();
  expect(text()).toContain("No matches.");
  await show(box("#a"));
  expect(client.calls).toEqual(["mentions:listData"]);

  setSystemTime(new Date(Date.now() + 3_000));
  await show(box(""));
  await show(box("#"));
  expect(client.calls).toHaveLength(2);
  expect(spinner()).not.toBeNull();
  expect(text()).not.toContain("No matches.");
  await client.answer([row("Apple")]);
  expect(options()[0]).toContain("Apple");
});
