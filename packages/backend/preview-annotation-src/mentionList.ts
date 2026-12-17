import { MENTION_TRIGGERS, type PickerItem } from "@eva/shared/mentionPicker";
import {
  EMPTY_MENTION_DRAFT,
  dismissMentionDraft,
  editMentionDraft,
  mentionDraftFromTokenized,
  mentionDraftMenu,
  pickMention,
  tokenizeMentionDraft,
  type MentionDraft,
  type MentionDraftMenu,
} from "@eva/shared/mentionDraft";

const MAX_HEIGHT_PX = 200;

/** Give `position: relative` to the element that holds the list. */
export const MENTION_CSS = `
.picker { position: absolute; z-index: 1; left: 0; right: 0; top: calc(100% + 4px); max-height: ${MAX_HEIGHT_PX}px; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0; border-radius: var(--tip-radius); background: var(--popover); box-shadow: var(--bar-shadow); text-align: left; }
.picker.above { top: auto; bottom: calc(100% + 4px); }
.picker[hidden] { display: none; }
.picker .row { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: calc(100% - 8px); margin: 0 4px; padding: 6px 8px; border-radius: 8px; cursor: pointer; font-size: 14px; line-height: 20px; color: var(--surface-text); }
.picker .row[aria-selected="true"] { background: var(--active-bg); font-weight: 500; }
.picker .row .at { flex: none; color: var(--idle-text); }
.picker .row .label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.picker .row .badge { flex: none; padding: 2px 6px; border-radius: 6px; background: var(--disc); font-size: 10px; line-height: 12px; font-weight: 500; color: var(--idle-text); }
.picker .empty { display: block; margin: 0; padding: 8px 12px; font-size: 12px; line-height: 16px; color: var(--idle-text); }
`;

/**
 * `note` is the text as the server stores it, each pick as its `@[Name](id)`
 * token; `load` replaces the text, a stored note's tokens becoming picks again;
 * `keydown` takes arrows, Enter, Tab and Escape while the list is open and is
 * true when it used the key.
 */
export interface MentionList {
  list: HTMLDivElement;
  note(): string;
  load(tokenized: string): void;
  keydown(event: KeyboardEvent): boolean;
}

function span(className: string, text: string): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

/**
 * The chat composer's `@` picker for a plain textarea: Eva and the repo's
 * teammates (`people`), filtered as the person types, picked by arrows and
 * Enter/Tab or a click, saved in the chat's mention token format.
 */
export function mentionList(
  field: HTMLTextAreaElement,
  people: Promise<PickerItem[]> | null,
  onPick: () => void,
): MentionList {
  const list = document.createElement("div");
  list.className = "picker";
  list.hidden = true;
  list.id = "eva-mentions";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", MENTION_TRIGGERS.at.title);

  let rows: PickerItem[] = [];
  let draft: MentionDraft = EMPTY_MENTION_DRAFT;
  let menu: MentionDraftMenu | null = null;
  let selected = 0;

  function render(): void {
    menu = people ? mentionDraftMenu(draft, { mentions: rows, skills: [] }) : null;
    list.replaceChildren();
    list.hidden = menu === null;
    field.setAttribute("aria-expanded", String(menu !== null));
    if (!menu) {
      field.removeAttribute("aria-controls");
      return;
    }
    field.setAttribute("aria-controls", list.id);
    const rect = field.getBoundingClientRect();
    list.classList.toggle(
      "above",
      rect.bottom + MAX_HEIGHT_PX > window.innerHeight && rect.top > window.innerHeight - rect.bottom,
    );
    selected = Math.min(selected, Math.max(0, menu.rows.length - 1));
    if (menu.rows.length === 0) {
      list.appendChild(span("empty", "No matches."));
      return;
    }
    menu.rows.forEach((item, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "row";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(index === selected));
      row.append(span("at", MENTION_TRIGGERS.at.char), span("label", item.label));
      if (item.badge) row.append(span("badge", item.badge));
      row.addEventListener("mousedown", (event) => {
        event.preventDefault();
        pick(item);
      });
      list.appendChild(row);
    });
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }

  function pick(item: PickerItem): void {
    if (!menu) return;
    draft = pickMention(draft, menu.trigger, item);
    field.value = draft.text;
    const caret = (draft.inserted?.startIndex ?? 0) + (draft.inserted?.token.length ?? 0) + 1;
    field.setSelectionRange(caret, caret);
    selected = 0;
    render();
    onPick();
  }

  void people?.then((items) => {
    rows = items;
    render();
  });
  field.addEventListener("input", () => {
    draft = editMentionDraft(draft, field.value);
    selected = 0;
    render();
  });

  return {
    list,
    note: () => tokenizeMentionDraft(editMentionDraft(draft, field.value)).trim(),
    load(tokenized) {
      draft = mentionDraftFromTokenized(tokenized);
      field.value = draft.text;
      render();
    },
    keydown(event) {
      if (!menu) return false;
      const count = menu.rows.length;
      const row = menu.rows[selected];
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
        selected = (selected + (event.key === "ArrowDown" ? 1 : count - 1)) % count;
        render();
      } else if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && row) {
        pick(row);
      } else if (event.key === "Escape") {
        draft = dismissMentionDraft(draft);
        render();
      } else {
        return false;
      }
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
  };
}
