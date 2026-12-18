export const MENTION_CHIP_CLASS =
  "inline-flex max-sm:max-w-full items-center rounded-full bg-mention px-2 py-0.5 text-xs font-medium text-mention-foreground";

export const SKILL_CHIP_CLASS = MENTION_CHIP_CLASS;

export const MENTION_CHIP_SELF_CLASS = MENTION_CHIP_CLASS.replace(
  "bg-mention ",
  "bg-mention-self ",
);

export const EDITOR_CHIP_CLICKABLE_CLASS =
  "cursor-pointer transition-[background-color] hover:bg-primary/20";
