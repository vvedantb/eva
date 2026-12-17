const UI_TASK_SECTION_MARKERS = ["## route", "## control", "## acceptance"];

const UI_TASK_KEYWORDS: readonly string[] = [
  "dropdown",
  "select",
  "selector",
  "filter",
  "modal",
  "dialog",
  "drawer",
  "popover",
  "tooltip",
  "button",
  "badge",
  "card",
  "tab",
  "header",
  "row",
  "column",
  "page",
  "screen",
  "view",
  "layout",
  "style",
  "styling",
  "padding",
  "margin",
  "border",
  "font",
  "scroll",
  "scrollbar",
  "hover",
  "click",
  "colour",
  "color",
  "icon",
  "avatar",
  "chip",
  "banner",
  "toast",
  "spinner",
  "indicator",
  "animation",
  "timeline",
  "pagination",
  "sidebar",
  "composer",
  "form",
  "input",
  "checkbox",
  "toggle",
  "design",
  "redesign",
  "visible",
  "display",
  "render",
  "renderer",
  "ui",
  "ux",
];

const OPTIONAL_INFLECTION = "(?:s|es|d|ed|ing)?";

const WHOLE_WORD_UI_KEYWORD_PATTERN = new RegExp(
  `\\b(?:${UI_TASK_KEYWORDS.join("|")})${OPTIONAL_INFLECTION}\\b`,
);

/** True when the task title/description looks like a user-facing UI change. */
export function isUiImplementationTask(input: {
  title: string;
  description?: string;
}): boolean {
  const combined = `${input.title}\n${input.description ?? ""}`.toLowerCase();
  if (UI_TASK_SECTION_MARKERS.some((marker) => combined.includes(marker))) {
    return true;
  }
  return WHOLE_WORD_UI_KEYWORD_PATTERN.test(combined);
}
