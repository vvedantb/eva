import {
  chatAttachmentErrorMessage,
  COMPOSER_PLUS_MENU_COPY,
  isImageContentType,
  labelForAttachment,
  pastedImageFiles,
  splitAttachmentFiles,
} from "@eva/shared/attachmentLabels";

/**
 * The look of a composer's pending files and its "+" menu (the comment card
 * and the comments drawer's reply box): the web `ChatAttachmentPreview`
 * thumbs and chips, and the chat composer's compact `ComposerPlusMenu`.
 */
export const TRAY_CSS = `
.files { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
.files[hidden], .plus .menu[hidden], input[type="file"] { display: none; }
.thumb, .file { position: relative; box-sizing: border-box; border: 1px solid var(--border); border-radius: var(--tip-radius); background: var(--muted); }
.thumb { width: 64px; height: 64px; overflow: hidden; }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.file { display: flex; align-items: center; gap: 8px; max-width: 192px; padding: 6px 8px; font-size: 12px; line-height: 16px; }
.file span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.files svg, .plus svg { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.files button.remove { position: absolute; top: 2px; right: 2px; height: auto; padding: 2px; background: var(--popover); color: var(--surface-text); opacity: 0; }
.files button.remove svg { width: 12px; height: 12px; }
.thumb:hover .remove, .file:hover .remove, .remove:focus-visible { opacity: 1; }
.plus { position: relative; }
.plus > button { width: 32px; height: 32px; padding: 0; background: var(--muted); color: var(--surface-text); }
.plus .menu { position: absolute; z-index: 2; left: 0; top: calc(100% + 4px); min-width: 208px; padding: 4px; border-radius: var(--tip-radius); background: var(--popover); box-shadow: var(--bar-shadow); }
.plus .menu.above { top: auto; bottom: calc(100% + 4px); }
.plus .menu button { justify-content: flex-start; width: 100%; height: 32px; padding: 0 8px; border-radius: 8px; font-size: 14px; font-weight: 400; color: var(--surface-text); }
`;

const PLUS_ICON =
  '<svg viewBox="0 0 24 24"><path d="M12 5l0 14"/><path d="M5 12l14 0"/></svg>';
const FILE_ICON =
  '<svg viewBox="0 0 24 24"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z"/></svg>';
const X_ICON = '<svg viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg>';
const MENU_HEIGHT_PX = 48;

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

function chip(url: string | null, name: string, contentType: string | null): HTMLElement {
  const box = make("div", url ? "thumb" : "file");
  if (url) {
    const image = make("img", "");
    image.src = url;
    image.alt = name || "Attached image";
    box.appendChild(image);
  } else {
    box.innerHTML = FILE_ICON;
    box.appendChild(make("span", "")).textContent = labelForAttachment(name, contentType);
  }
  return box;
}

export interface AttachmentTray {
  strip: HTMLElement;
  plus: HTMLElement;
  files(): File[];
  add(files: File[]): void;
  clear(): void;
  lock(locked: boolean): void;
}

/**
 * A composer's files under the chat's attachment rules
 * (`splitAttachmentFiles`): the "+" menu's "Attach files", images pasted into
 * `field`, and files dropped on `dropZone`. `strip` shows them with a remove
 * button each; `plus` is the menu. `onChange` runs after the files change
 * (the caller re-lays out); `onError` gets a rejection's copy. While
 * `lock(true)` (a send in flight) it takes and removes nothing.
 */
export function attachmentTray({
  field,
  dropZone,
  onChange,
  onError,
}: {
  field: HTMLTextAreaElement;
  dropZone: HTMLElement;
  onChange: () => void;
  onError: (message: string) => void;
}): AttachmentTray {
  let files: Array<{ file: File; url: string | null }> = [];
  let locked = false;
  const strip = make("div", "files");
  strip.hidden = true;

  function render(): void {
    strip.replaceChildren();
    strip.hidden = files.length === 0;
    for (const entry of files) {
      const box = chip(entry.url, entry.file.name, entry.file.type);
      const remove = make("button", "remove");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove attachment");
      remove.innerHTML = X_ICON;
      remove.addEventListener("click", () => {
        if (locked) return;
        if (entry.url) URL.revokeObjectURL(entry.url);
        files = files.filter((other) => other !== entry);
        render();
      });
      box.appendChild(remove);
      strip.appendChild(box);
    }
    onChange();
  }

  function add(incoming: File[]): void {
    if (locked || incoming.length === 0) return;
    const { accepted, rejections } = splitAttachmentFiles(incoming, files.length);
    if (rejections.length > 0) {
      onError(rejections.map((code) => chatAttachmentErrorMessage({ code })).join(" "));
    }
    if (accepted.length === 0) return;
    files = [
      ...files,
      ...accepted.map((file) => ({
        file,
        url: isImageContentType(file.type) ? URL.createObjectURL(file) : null,
      })),
    ];
    render();
  }

  const picker = make("input", "");
  picker.type = "file";
  picker.multiple = true;
  picker.addEventListener("change", () => {
    add([...(picker.files ?? [])]);
    picker.value = "";
  });
  const plus = make("div", "plus");
  const trigger = make("button", "");
  trigger.type = "button";
  trigger.innerHTML = PLUS_ICON;
  trigger.setAttribute("aria-label", COMPOSER_PLUS_MENU_COPY.trigger);
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  const menu = make("div", "menu");
  menu.hidden = true;
  menu.setAttribute("role", "menu");
  const attach = make("button", "");
  attach.type = "button";
  attach.setAttribute("role", "menuitem");
  attach.innerHTML = FILE_ICON;
  attach.append(COMPOSER_PLUS_MENU_COPY.attachFiles);
  menu.appendChild(attach);
  plus.append(trigger, menu, picker);

  let menuOpen = false;
  function setMenu(open: boolean): void {
    menuOpen = open;
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const rect = trigger.getBoundingClientRect();
    menu.classList.toggle("above", rect.bottom + MENU_HEIGHT_PX > window.innerHeight);
    attach.focus();
  }
  trigger.addEventListener("click", () => setMenu(!menuOpen));
  attach.addEventListener("click", () => {
    setMenu(false);
    picker.click();
  });
  plus.addEventListener("focusout", (event) => {
    if (!(event.relatedTarget instanceof Node) || !plus.contains(event.relatedTarget)) {
      setMenu(false);
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    setMenu(false);
    trigger.focus();
  });

  field.addEventListener("paste", (event) => {
    const images = pastedImageFiles(event.clipboardData?.files ?? []);
    if (images.length === 0) return;
    event.preventDefault();
    add(images);
  });
  dropZone.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
  });
  dropZone.addEventListener("drop", (event) => {
    const dropped = [...(event.dataTransfer?.files ?? [])];
    if (dropped.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    add(dropped);
  });

  return {
    strip,
    plus,
    files: () => files.map((entry) => entry.file),
    add,
    clear() {
      for (const entry of files) {
        if (entry.url) URL.revokeObjectURL(entry.url);
      }
      files = [];
      render();
    },
    lock(next) {
      locked = next;
      trigger.disabled = next;
    },
  };
}
