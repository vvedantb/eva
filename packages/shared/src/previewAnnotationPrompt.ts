import { buildAnnotationDisplay as buildDisplayText, type PreviewAnnotation } from "./previewAnnotationDisplay";
import type { PreviewAnnotationContext, PreviewSourceLocation } from "./previewAnnotationContext";
import { elementFingerprint } from "./previewComments";
import { SHORT_REPLY_RULE } from "./shortReplyRule";

/** Attributes teams add on purpose to name an element; the selector prefers them. */
export const PREVIEW_TEST_ID_ATTRIBUTES = ["data-testid", "data-test", "data-qa", "data-cy"] as const;

const PROMPT_ATTRIBUTES = [
  ...PREVIEW_TEST_ID_ATTRIBUTES,
  "data-component",
  "data-element",
  "name",
  "href",
  "src",
  "type",
  "placeholder",
  "alt",
  "for",
];

function cleanClassName(cls: string): string {
  return cls.replace(/_+[a-zA-Z0-9]{5,}_*$/, "");
}

function elementChip(ctx: PreviewAnnotationContext): string {
  const first = ctx.classNames[0];
  const cleaned = first ? cleanClassName(first) || first : "";
  const cls = cleaned ? `.${cleaned}` : "";
  return `<${ctx.tagName}${cls}>`;
}

export function formatSourceLocation(source: PreviewSourceLocation): string {
  const position = source.line ? `:${source.line}${source.column ? `:${source.column}` : ""}` : "";
  return `${source.file}${position}`;
}

const PAGE_TITLE_LENGTH = 120;

export function annotationRef(ctx: PreviewAnnotationContext): PreviewAnnotation {
  return {
    pagePath: ctx.pagePath,
    element: elementChip(ctx),
    selector: ctx.selector,
    ...(ctx.path ? { path: ctx.path } : {}),
    text: elementFingerprint(ctx.textContent),
    ...(ctx.point ? { point: ctx.point } : {}),
    ...(ctx.pageTitle?.trim() ? { pageTitle: ctx.pageTitle.trim().slice(0, PAGE_TITLE_LENGTH) } : {}),
  };
}

export function buildAnnotationDisplay(feedback: string, ctx: PreviewAnnotationContext): string {
  return buildDisplayText(feedback, annotationRef(ctx));
}

function annotationLines(ctx: PreviewAnnotationContext): string[] {
  const lines: string[] = [];
  const title = ctx.pageTitle?.trim();
  lines.push(`- Page: \`${ctx.pagePath}\`${title ? ` (${title.slice(0, PAGE_TITLE_LENGTH)})` : ""}`);
  lines.push(`- Element: \`${elementChip(ctx)}\``);
  if (ctx.source) {
    const component = ctx.source.component ? `\`<${ctx.source.component}>\`` : "";
    const via = !component ? "" : ctx.source.kind === "component" ? ` (inside ${component})` : ` (JSX for ${component})`;
    lines.push(`- Source: \`${formatSourceLocation(ctx.source)}\`${via}`);
  }
  if (ctx.reactComponents.length > 0) {
    lines.push(`- React: \`${[...ctx.reactComponents].reverse().join(" > ")}\``);
  }
  lines.push(`- Selector: \`${ctx.selector}\``);
  if (ctx.id) lines.push(`- ID: \`${ctx.id}\``);
  if (ctx.classNames.length > 0) lines.push(`- Classes: \`${ctx.classNames.join(" ")}\``);
  const attributes = PROMPT_ATTRIBUTES.flatMap((name) => {
    const value = ctx.attributes[name];
    return value === undefined ? [] : [`${name}="${value}"`];
  });
  if (attributes.length > 0) lines.push(`- Attributes: \`${attributes.join(" ")}\``);
  if (ctx.selectedText) lines.push(`- Selected text: "${ctx.selectedText}"`);
  if (ctx.textContent) lines.push(`- Text: ${ctx.textContent}`);
  if (ctx.accessibility) lines.push(`- Accessibility: ${ctx.accessibility}`);
  if (ctx.fullPath) lines.push(`- Full path: \`${ctx.fullPath}\``);
  if (ctx.nearbyElements) lines.push(`- Nearby: ${ctx.nearbyElements}`);
  if (ctx.nearbyText && ctx.nearbyText !== ctx.textContent) lines.push(`- Context text: ${ctx.nearbyText}`);
  const styles = ctx.computedStyles;
  lines.push(
    `- Styles: ${
      ctx.stylesSummary ||
      `color=${styles.color}; background=${styles.backgroundColor}; font=${styles.fontSize}/${styles.fontWeight} ${styles.fontFamily}; display=${styles.display}; position=${styles.position}`
    }`,
  );
  const box = ctx.boundingRect;
  const viewport = ctx.environment
    ? ` in a ${ctx.environment.viewportWidth}×${ctx.environment.viewportHeight} viewport @${ctx.environment.devicePixelRatio}x`
    : "";
  lines.push(
    `- Box: ${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}×${Math.round(box.height)}px${viewport}`,
  );
  return lines;
}

/** Feedback plus everything captured about the element, as one block an agent can act on. */
export function formatAnnotationRequest(feedback: string, ctx: PreviewAnnotationContext): string {
  const block = ["**Preview annotation**", ...annotationLines(ctx)].join("\n");
  const note = feedback.trim();
  return `${note ? `${note}\n\n---\n` : ""}${block}\n\n\`\`\`html\n${ctx.outerHTML}\n\`\`\``;
}

export function buildAnnotationPrompt(feedback: string, ctx: PreviewAnnotationContext): string {
  return `${formatAnnotationRequest(feedback, ctx)}\n\nYour reply also shows under this comment in the preview. ${SHORT_REPLY_RULE}`;
}
