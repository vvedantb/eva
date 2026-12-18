import { createRoot } from "react-dom/client";
import { memo, useLayoutEffect } from "react";
import { makeFunctionReference } from "convex/server";
import { convex } from "@/lib/convex";
import { buildDiffFileEntries, unifiedDiffLines, visibleChatMessages } from "@eva/shared";
import { collectThreadFindDocuments, findThreadMatches } from "@eva/shared/threadFind";
import { findTurnWindowStart, TRANSCRIPT_TURN_WINDOW } from "@/lib/components/chat/turnWindow";

const root = createRoot(document.getElementById("root"));
const history = Array.from({ length: 1000 }, (_, i) => ({
  id: String(i), role: i % 2 ? "assistant" : "user",
  content: "Message " + i + " with a code snippet and additional text. ".repeat(12),
}));
const documents = collectThreadFindDocuments(history.map(m => ({ id: m.id, text: m.content })));
const patch = Array.from({ length: 100 }, (_, i) =>
  "diff --git a/file" + i + " b/file" + i + "\n@@ -1,50 +1,50 @@\n" + "-old\n+new\n".repeat(50)).join("");
let renders = 0;
const Row = memo(function Row({ message }) {
  renders++;
  return <article>{message.content}</article>;
});
function View({ messages, label, done }) {
  const rows = visibleChatMessages(messages, true);
  const start = findTurnWindowStart(rows, TRANSCRIPT_TURN_WINDOW);
  useLayoutEffect(() => { requestAnimationFrame(done); }, [done]);
  return <main><header>{label}</header>{rows.slice(start).map(message =>
    <Row key={message.id} message={message} />)}</main>;
}

function render(key, messages, label = "") {
  return new Promise(resolve => root.render(
    <View key={key} messages={messages} label={label} done={resolve} />,
  ));
}

const query = makeFunctionReference("fixture:sidebar");
async function subscribe(index) {
  const watch = convex.watchQuery(query, { index });
  const { promise, resolve } = Promise.withResolvers();
  const first = watch.onUpdate(resolve);
  const second = watch.onUpdate(() => {});
  await promise;
  const result = watch.localQueryResult();
  first();
  second();
  if (result !== 100) throw new Error("Missing sidebar result");
}

window.streamFor = async count => {
  const started = performance.now();
  let content = "";
  for (let i = 0; i < count; i++) {
    content += "word ";
    await render("longStream", [...history, { id: "live", role: "assistant", content }]);
  }
  return performance.now() - started;
};
window.cycle = async count => {
  for (let i = 0; i < count; i++) {
    await render("chat" + i, history);
    await render("empty", []);
  }
};

window.interact = async index => {
  const results = {};
  let started = performance.now();
  const lap = name => {
    const now = performance.now();
    results[name] = now - started;
    started = now;
  };
  await subscribe(index);
  lap("query");
  await render("sidebar", [], Array.from({ length: 100 }, (_, i) => <span key={i}>Repository {i}</span>));
  lap("sidebar");
  await render("palette", [], <input aria-label="Find" autoFocus />);
  lap("palette");
  const input = document.querySelector("input");
  input.value = "test";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, data: "t" }));
  await new Promise(requestAnimationFrame);
  lap("typing");
  const entries = buildDiffFileEntries(patch);
  if (entries.length !== 100) throw new Error("Diff file count mismatch");
  const lines = entries.flatMap(entry => unifiedDiffLines(entry.patch));
  if (lines.length < 10000) throw new Error("Diff rows missing");
  await render("review", [], lines.slice(0, 100).map((line, i) => <pre key={i}>{JSON.stringify(line)}</pre>));
  lap("largeDiff");
  await render("session", history);
  lap("chatOpen");
  if (document.querySelectorAll("article").length !== 50) throw new Error("Broken transcript window");
  await render("tab", history);
  lap("tabSwitch");
  const sent = [...history, { id: "sent", role: "user", content: "Hello" }];
  await render("tab", sent);
  lap("send");
  const before = renders;
  await render("tab", [...sent, { id: "reply", role: "assistant", content: "Hi" }]);
  lap("stream");
  results.streamRows = renders - before;
  const restore = JSON.parse(JSON.stringify(history));
  await render("resumed", restore);
  lap("restore");
  const hits = findThreadMatches(documents, "Message " + (900 + index));
  if (hits.length !== 1) throw new Error("Search failed");
  await render("search", [history[900 + index]]);
  lap("search");
  await render("chat", history);
  const frames = [];
  for (let i = 0; i < 10; i++) {
    const t = await new Promise(requestAnimationFrame);
    window.scrollTo(0, i * 250);
    frames.push(t);
  }
  if (!window.scrollY) throw new Error("Transcript did not scroll");
  results.slowFrames = frames.slice(1).filter((t, i) => t - frames[i] > 34).length;
  return results;
};
