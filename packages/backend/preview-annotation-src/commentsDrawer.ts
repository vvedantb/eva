import {
  listComments,
  listThread,
  sendReply,
  setCommentResolved,
  type EvaComment,
  type EvaSession,
} from "./evaApi";
import { PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import { userInitials } from "@eva/shared/userInitials";
import { applyTheme, getTheme, SCROLLBAR_CSS } from "./theme";

export interface CommentsDrawer {
  setDetached(ids: string[]): void;
  focusComment(id: string): void;
  refresh(): void;
  close(): void;
}

export type DrawerScope = "page" | "all";

const POLL_MS = 3_000;
const REOPEN_KEY = "eva-preview-comments-reopen";
const REVEAL_KEY = "eva-preview-comments-reveal";
const MAX_WIDTH_PX = 320;
const MAX_SHARE = 0.62;
const INSET_PX = 8;

const STYLES = `${SCROLLBAR_CSS}
:host { all: initial; position: fixed; z-index: 2147483647; top: ${INSET_PX}px; right: ${INSET_PX}px; bottom: ${INSET_PX}px; font: 16px/24px var(--font); letter-spacing: -0.02em; }
.drawer { box-sizing: border-box; display: flex; flex-direction: column; width: var(--drawer-width); height: 100%; overflow: hidden; border-radius: var(--tip-radius); background: var(--field); color: var(--surface-text); box-shadow: var(--bar-shadow); opacity: 0; transform: scale(0.98); transition: opacity 160ms ease-out, transform 160ms cubic-bezier(0.2, 0.9, 0.3, 1); }
.drawer.in { opacity: 1; transform: none; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 4px; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0; }
.filters { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 0 12px 6px; }
.seg { box-sizing: border-box; display: inline-flex; align-items: center; height: 32px; padding: 4px; border-radius: var(--tip-radius); background: var(--tab-track); color: var(--idle-text); }
.seg button { gap: 0; height: 24px; padding: 0 10px; border-radius: 16px; font-size: 12px; line-height: 16px; font-weight: 500; letter-spacing: 0.005em; color: var(--idle-text); }
.seg button[aria-pressed="true"] { background: var(--tab-pill); color: var(--surface-text); }
.list { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.group { display: flex; flex-direction: column; gap: 8px; }
.group h3 button { all: unset; max-width: 100%; overflow: hidden; text-overflow: ellipsis; cursor: pointer; text-underline-offset: 2px; }
.group h3 button:hover { background: none; color: var(--surface-text); text-decoration: underline; }
.group h3 { margin: 0; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 11px/16px Menlo, ui-monospace, SFMono-Regular, monospace; letter-spacing: 0.01em; color: var(--idle-text); }
.empty { margin: 0; padding: 24px 12px; text-align: center; font-size: 14px; line-height: 20px; color: var(--idle-text); }
.item { padding: 10px; border-radius: var(--tip-radius); background: var(--disc); box-shadow: var(--tip-shadow); opacity: 1; }
.item.enter { animation: enter 200ms ease-out both; }
.item.done { opacity: 0.7; }
@keyframes enter { from { opacity: 0; transform: translateY(4px); } }
.meta { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--idle-text); }
.chip { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 6px; border: 1px solid var(--border); border-radius: 10px; background: var(--field); color: var(--surface-text); font-family: Menlo, ui-monospace, SFMono-Regular, monospace; }
.time { margin-left: auto; flex: none; font-variant-numeric: tabular-nums; }
.feedback { margin: 0; font-size: 14px; line-height: 20px; letter-spacing: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.reply { margin-top: 8px; padding: 6px 8px; border-radius: 10px; background: var(--muted); font-size: 12px; line-height: 16px; letter-spacing: 0.005em; color: var(--idle-text); }
.reply b { display: block; margin-bottom: 2px; font-weight: 500; color: var(--surface-text); }
.reply p { margin: 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.working { display: flex; align-items: center; gap: 6px; }
.working i { width: 6px; height: 6px; border-radius: 999px; background: var(--primary); animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
@keyframes pulse { 50% { opacity: 0.5; } }
.queued { margin: 8px 0 0; padding: 6px 8px; border-radius: 10px; background: var(--muted); font-size: 12px; line-height: 16px; letter-spacing: 0.005em; color: var(--warning); }
.note { margin: 8px 0 0; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--idle-text); }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; }
button { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: 999px; cursor: pointer; font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; color: var(--idle-text); transition: transform 120ms ease; }
button:hover { background: var(--hover-bg); color: var(--hover-text); }
button:active { transform: scale(0.96); }
button:focus-visible { outline: 2px solid var(--active-text); outline-offset: 1px; }
button.secondary { background: var(--active-bg); color: var(--secondary-text); }
button.secondary:hover { opacity: 0.9; }
button:disabled { opacity: 0.45; cursor: default; pointer-events: none; }
button.icon { width: 24px; height: 24px; padding: 0; }
.actions { display: flex; align-items: center; gap: 4px; }
.author { flex: none; font-weight: 500; color: var(--surface-text); }
.avatar { flex: none; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 999px; background: var(--avatar-bg); color: var(--avatar-text); font-size: 10px; line-height: 1; font-weight: 500; user-select: none; }
.thread-link { height: 24px; margin: 6px 0 0 -4px; padding: 0 4px; border-radius: 8px; font-weight: 500; color: var(--active-text); }
.thread { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.post { font-size: 12px; line-height: 16px; letter-spacing: 0.005em; }
.post .meta { margin-bottom: 2px; }
.post p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.compose { display: flex; align-items: flex-end; gap: 6px; padding: 6px 8px; border-radius: var(--tip-radius); background: var(--field); }
.compose textarea { all: unset; box-sizing: border-box; flex: 1; min-width: 0; min-height: 20px; max-height: 120px; font-size: 13px; line-height: 18px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--surface-text); }
.compose textarea::placeholder { color: var(--idle-text); }
.item.focus { animation: nudge 300ms ease-out; }
@keyframes nudge { 50% { transform: scale(1.02); } }
@media (prefers-reduced-motion: reduce) { .item.focus { animation: none; } }
.detached { margin: 8px 0 0; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--warning); }
.snap { display: block; width: 100%; max-height: 160px; margin-top: 6px; object-fit: cover; object-position: center; border-radius: 8px; background: var(--muted); }
.error { margin: 0; font-size: 11px; line-height: 16px; color: var(--destructive); }
svg { width: 14px; height: 14px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
`;

const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5l10 -10"/></svg>';
const UNDO =
  '<svg viewBox="0 0 24 24"><path d="M9 14l-4 -4l4 -4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/></svg>';
const CLICK =
  '<svg viewBox="0 0 24 24"><path d="M3 12l3 0"/><path d="M12 3l0 3"/><path d="M7.8 7.8l-2.2 -2.2"/><path d="M16.2 7.8l2.2 -2.2"/><path d="M7.8 16.2l-2.2 2.2"/><path d="M12 12l9 3l-4 2l-2 4l-3 -9"/></svg>';
const REPLY =
  '<svg viewBox="0 0 24 24"><path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12"/><path d="M11 8l-3 3l3 3"/><path d="M16 11h-8"/></svg>';
const SEND =
  '<svg viewBox="0 0 24 24"><path d="M12 5l0 14"/><path d="M18 11l-6 -6"/><path d="M6 11l6 -6"/></svg>';
const ARROW_UP_RIGHT =
  '<svg viewBox="0 0 24 24"><path d="M17 7l-10 10"/><path d="M8 7l9 0l0 9"/></svg>';

function ago(timestamp: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function pathOnly(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/**
 * What a page link saved before the page loaded, read once: the drawer scope
 * to reopen, and the comment a View should reveal on the new page.
 */
export function takeReopen(): { scope: DrawerScope; reveal: string | null } | null {
  try {
    const scope = window.sessionStorage.getItem(REOPEN_KEY);
    const reveal = window.sessionStorage.getItem(REVEAL_KEY);
    window.sessionStorage.removeItem(REOPEN_KEY);
    window.sessionStorage.removeItem(REVEAL_KEY);
    return scope === "page" || scope === "all" ? { scope, reveal } : null;
  } catch {
    return null;
  }
}

function openPage(path: string, scope: DrawerScope, reveal?: string): void {
  try {
    window.sessionStorage.setItem(REOPEN_KEY, scope);
    if (reveal) window.sessionStorage.setItem(REVEAL_KEY, reveal);
  } catch {
  }
  window.location.assign(path);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function openCommentsDrawer({
  session,
  scope: initialScope,
  onClose,
  onCount,
  onSelectElement,
  onComments,
  onReveal,
  selectShortcutLabel,
}: {
  session: EvaSession;
  scope: DrawerScope;
  onClose: () => void;
  onCount: (count: number) => void;
  onComments: (comments: EvaComment[]) => void;
  onReveal: (comment: EvaComment) => void;
  onSelectElement: () => void;
  selectShortcutLabel: string;
}): CommentsDrawer {
  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  applyTheme(host, getTheme());
  const resize = (): void => {
    const width = Math.min(MAX_WIDTH_PX, Math.round(window.innerWidth * MAX_SHARE));
    host.style.setProperty("--drawer-width", `${width}px`);
  };
  resize();
  window.addEventListener("resize", resize);
  const shadow = host.attachShadow({ mode: "open" });
  const style = el("style", "");
  style.textContent = STYLES;

  let comments: EvaComment[] = [];
  let shownJson = "";
  let loaded = false;
  let pendingFocus: string | null = null;
  const threads = new Map<string, CommentThread>();
  let scope: DrawerScope = initialScope;
  let status: "open" | "resolved" = "open";
  let detached = new Set<string>();
  const entered = new Set<string>();

  const drawer = el("div", "drawer");
  const head = el("div", "head");
  head.appendChild(el("span", "", PREVIEW_COMMENTS_COPY.title));
  const closeButton = el("button", "icon");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Close comments");
  closeButton.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg>';
  const selectButton = el("button", "icon");
  selectButton.type = "button";
  selectButton.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.selectElement);
  selectButton.title = `${PREVIEW_COMMENTS_COPY.selectElement} (${selectShortcutLabel})`;
  selectButton.innerHTML = CLICK;
  selectButton.addEventListener("click", onSelectElement);
  const actions = el("div", "actions");
  actions.append(selectButton, closeButton);
  head.appendChild(actions);
  const filters = el("div", "filters");
  const list = el("div", "list");
  drawer.append(head, filters, list);
  shadow.append(style, drawer);

  function segment<T extends string>(
    label: string,
    options: { value: T; text: string }[],
    current: T,
    pick: (value: T) => void,
  ): HTMLElement {
    const group = el("div", "seg");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    for (const option of options) {
      const button = el("button", "", option.text);
      button.type = "button";
      button.setAttribute("aria-pressed", String(option.value === current));
      button.addEventListener("click", () => pick(option.value));
      group.appendChild(button);
    }
    return group;
  }

  function card(comment: EvaComment): HTMLElement {
    const item = el("div", comment.resolved ? "item done" : "item");
    if (!entered.has(comment.id)) {
      entered.add(comment.id);
      item.classList.add("enter");
    }
    item.dataset.id = comment.id;
    const meta = el("div", "meta");
    const avatar = el("span", "avatar", userInitials({ fullName: comment.author }));
    avatar.setAttribute("aria-hidden", "true");
    meta.append(
      avatar,
      el("span", "author", comment.author),
      el("span", "chip", comment.element),
      el("span", "time", ago(comment.timestamp)),
    );
    item.append(meta, el("p", "feedback", comment.feedback));
    if (detached.has(comment.id)) {
      item.appendChild(el("p", "detached", PREVIEW_COMMENTS_COPY.detached));
      if (comment.snapshotUrl) {
        const snap = el("img", "snap");
        snap.src = comment.snapshotUrl;
        snap.alt = PREVIEW_COMMENTS_COPY.snapshotAlt;
        snap.loading = "lazy";
        snap.addEventListener("error", () => snap.remove());
        item.appendChild(snap);
      }
    }
    if (comment.kind === "queued") {
      item.appendChild(el("p", "queued", "Queued, sends when Eva finishes"));
      return item;
    }
    const reply = comment.reply;
    if (reply && (reply.status === "working" || reply.status === "done")) {
      const box = el("div", "reply");
      box.appendChild(el("b", "", "Eva"));
      if (reply.status === "working") {
        const working = el("p", "working");
        working.append(el("i", ""), document.createTextNode("Working…"));
        box.appendChild(working);
      } else {
        box.appendChild(el("p", "", reply.excerpt));
      }
      item.appendChild(box);
    }
    const thread = threads.get(comment.id);
    if (comment.replies > 0) {
      const link = el(
        "button",
        "thread-link",
        comment.replies === 1 ? "1 reply" : `${comment.replies} replies`,
      );
      link.type = "button";
      link.addEventListener("click", () => toggleThread(comment.id));
      item.appendChild(link);
    }
    if (thread) {
      thread.refresh();
      item.appendChild(thread.node);
    }
    if (comment.resolved) {
      item.appendChild(
        el(
          "p",
          "note",
          `Resolved by ${comment.resolved.byName} · ${ago(comment.resolved.at)}`,
        ),
      );
    }
    const row = el("div", "row");
    if (comment.replies === 0 && !thread) {
      const replyButton = el("button", "");
      replyButton.type = "button";
      replyButton.innerHTML = REPLY;
      replyButton.append(document.createTextNode(PREVIEW_COMMENTS_COPY.reply));
      replyButton.addEventListener("click", () => toggleThread(comment.id));
      row.appendChild(replyButton);
    }
    const toggle = el("button", "");
    toggle.type = "button";
    toggle.innerHTML = comment.resolved ? UNDO : CHECK;
    toggle.append(document.createTextNode(comment.resolved ? "Reopen" : "Resolve"));
    toggle.addEventListener("click", () => {
      toggle.disabled = true;
      void setCommentResolved(session, comment.id, !comment.resolved)
        .then(refresh)
        .catch(() => {});
    });
    row.appendChild(toggle);
    const open = el("button", "secondary");
    open.type = "button";
    open.append(document.createTextNode(PREVIEW_COMMENTS_COPY.view));
    open.insertAdjacentHTML("beforeend", ARROW_UP_RIGHT);
    open.addEventListener("click", () => {
      if (pathOnly(comment.pagePath) === pathOnly(window.location.pathname)) {
        onReveal(comment);
      } else {
        openPage(comment.pagePath, scope, comment.id);
      }
    });
    row.appendChild(open);
    item.appendChild(row);
    return item;
  }

  function toggleThread(id: string): void {
    const open = threads.get(id);
    if (open) {
      threads.delete(id);
    } else {
      const created = openThread(session, id, () => void refresh());
      threads.set(id, created);
    }
    render();
    threads.get(id)?.focus();
  }

  function render(): void {
    const active = shadow.activeElement;
    const here = pathOnly(window.location.pathname + window.location.search);
    const isDone = (c: EvaComment) => c.resolved !== null;
    const inScope = (c: EvaComment) => scope === "all" || pathOnly(c.pagePath) === here;
    const inStatus = (c: EvaComment) => isDone(c) === (status === "resolved");
    const withStatus = comments.filter(inStatus);
    const withScope = comments.filter(inScope);
    const resolvedCount = withScope.filter(isDone).length;
    const onPage = withStatus.filter((c) => pathOnly(c.pagePath) === here).length;

    filters.replaceChildren(
      segment(
        "Which pages",
        [
          { value: "page" as const, text: `On this page (${onPage})` },
          { value: "all" as const, text: `All comments (${withStatus.length})` },
        ],
        scope,
        (value) => {
          scope = value;
          render();
        },
      ),
      segment(
        "Open or resolved",
        [
          { value: "open" as const, text: `Open (${withScope.length - resolvedCount})` },
          { value: "resolved" as const, text: `Resolved (${resolvedCount})` },
        ],
        status,
        (value) => {
          status = value;
          render();
        },
      ),
    );

    const shown = withStatus.filter(inScope);
    if (!loaded) {
      list.replaceChildren(el("p", "empty", "Loading…"));
    } else if (shown.length === 0) {
      list.replaceChildren(
        el(
          "p",
          "empty",
          status === "resolved"
            ? "No resolved comments."
            : scope === "page"
              ? "No open comments on this page. Use Select element to add one."
              : "No open comments. Use Select element to add one.",
        ),
      );
    } else {
      if (scope === "all") {
        const groups = new Map<string, EvaComment[]>();
        for (const comment of shown) {
          const key = pathOnly(comment.pagePath);
          groups.set(key, [...(groups.get(key) ?? []), comment]);
        }
        list.replaceChildren(
          ...[...groups].map(([path, group]) => {
            const section = el("section", "group");
            const heading = el("h3", "");
            if (path === here) {
              heading.textContent = path;
            } else {
              const link = el("button", "", path);
              link.type = "button";
              link.addEventListener("click", () => openPage(path, scope));
              heading.appendChild(link);
            }
            section.append(heading, ...group.map(card));
            return section;
          }),
        );
      } else {
        const section = el("section", "group");
        section.append(...shown.map(card));
        list.replaceChildren(section);
      }
    }
    onCount(comments.filter((c) => !isDone(c)).length);
    if (active instanceof HTMLElement && active.isConnected) active.focus();
  }

  function refresh(): Promise<void> {
    return listComments(session).then(
      (next) => {
        const json = JSON.stringify(next);
        comments = next;
        const changed = !loaded || json !== shownJson;
        shownJson = json;
        loaded = true;
        if (changed) {
          render();
          onComments(next);
        }
        if (pendingFocus !== null) {
          const id = pendingFocus;
          pendingFocus = null;
          focus(id);
        }
        else for (const thread of threads.values()) thread.refresh();
      },
      () => {
        loaded = true;
        render();
      },
    );
  }

  function focus(id: string): void {
    const comment = comments.find((c) => c.id === id);
    if (!comment) return;
    status = comment.resolved ? "resolved" : "open";
    render();
    const item = list.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (!item) return;
    item.scrollIntoView({ block: "nearest", behavior: "smooth" });
    item.classList.remove("focus");
    void item.offsetWidth;
    item.classList.add("focus");
  }

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    window.clearInterval(timer);
    window.removeEventListener("resize", resize);
    host.remove();
  }
  closeButton.addEventListener("click", () => {
    close();
    onClose();
  });
  for (const type of ["keydown", "keyup", "keypress"]) {
    shadow.addEventListener(type, (event) => event.stopPropagation());
  }
  shadow.addEventListener("keydown", (event) => {
    if (event instanceof KeyboardEvent && event.key === "Escape") {
      close();
      onClose();
    }
  });

  document.documentElement.appendChild(host);
  render();
  void refresh();
  window.requestAnimationFrame(() => drawer.classList.add("in"));
  const timer = window.setInterval(() => void refresh(), POLL_MS);

  return {
    setDetached(ids) {
      const next = new Set(ids);
      if (next.size === detached.size && ids.every((id) => detached.has(id))) {
        return;
      }
      detached = next;
      render();
    },
    focusComment(id) {
      if (loaded) focus(id);
      else pendingFocus = id;
    },
    refresh: () => void refresh(),
    close,
  };
}

interface CommentThread {
  node: HTMLElement;
  refresh(): void;
  focus(): void;
}

function openThread(
  session: EvaSession,
  id: string,
  onSent: () => void,
): CommentThread {
  const node = el("div", "thread");
  const posts = el("div", "thread");
  posts.style.marginTop = "0";
  const compose = el("div", "compose");
  const field = el("textarea", "");
  field.rows = 1;
  field.placeholder = PREVIEW_COMMENTS_COPY.replyPlaceholder;
  field.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.replyPlaceholder);
  const send = el("button", "icon");
  send.type = "button";
  send.setAttribute("aria-label", "Send reply");
  send.innerHTML = SEND;
  const error = el("p", "error");
  error.hidden = true;
  compose.append(field, send);
  node.append(posts, compose, error);

  let shown = "";
  function refresh(): void {
    void listThread(session, id).then(
      (replies) => {
        const json = JSON.stringify(replies);
        if (json === shown) return;
        shown = json;
        posts.replaceChildren(
          ...replies.map((reply) => {
            const post = el("div", "post");
            const meta = el("div", "meta");
            meta.append(el("span", "author", reply.author), el("span", "time", ago(reply.timestamp)));
            const body = reply.working
              ? el("p", "working")
              : el("p", "", reply.text);
            if (reply.working) {
              body.append(el("i", ""), document.createTextNode(PREVIEW_COMMENTS_COPY.working));
            }
            post.append(meta, body);
            return post;
          }),
        );
      },
      () => {},
    );
  }

  function submit(): void {
    const content = field.value.trim();
    if (!content || send.disabled) return;
    send.disabled = true;
    error.hidden = true;
    sendReply(session, id, content).then(
      () => {
        field.value = "";
        send.disabled = false;
        refresh();
        onSent();
      },
      (reason: unknown) => {
        send.disabled = false;
        error.textContent = reason instanceof Error ? reason.message : "Could not send";
        error.hidden = false;
      },
    );
  }
  send.addEventListener("click", submit);
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  });
  refresh();
  return { node, refresh, focus: () => field.focus() };
}
