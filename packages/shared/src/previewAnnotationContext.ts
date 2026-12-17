import {
  buildAnnotationDisplay as buildDisplayText,
  type PreviewAnnotation,
} from "./previewAnnotationDisplay";
import { elementFingerprint, type PreviewPagePoint } from "./previewComments";

/**
 * The element context the injected preview script captures, how to read it back
 * from an untrusted message, and the prompt text built from it. Shared so the
 * Eva page and the direct-link HTTP route (which receives the same object from
 * the injected script) produce the same prompt.
 */

export interface PreviewAnnotationContext {
  tagName: string;
  id: string;
  classNames: string[];
  selector: string;
  /** `previewElementPath`; absent from scripts older than pin anchors. */
  path?: string;
  /** Where the person clicked, in page pixels. */
  point?: PreviewPagePoint;
  textContent: string;
  outerHTML: string;
  attributes: Record<string, string>;
  boundingRect: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  computedStyles: {
    color: string;
    backgroundColor: string;
    fontSize: string;
    fontWeight: string;
    fontFamily: string;
    display: string;
    position: string;
    margin: string;
    padding: string;
    borderRadius: string;
  };
  reactComponents: string[];
  accessibility?: string;
  nearbyText?: string;
  nearbyElements?: string;
  fullPath?: string;
  stylesSummary?: string;
  environment?: {
    viewportWidth: number;
    viewportHeight: number;
    devicePixelRatio: number;
    userAgent: string;
  };
  pageUrl: string;
  pagePath: string;
  pageTitle?: string;
  capturedAt: number;
}

export function parseRect(value: object): {
  top: number;
  left: number;
  width: number;
  height: number;
} | null {
  if (
    !("top" in value) ||
    !("left" in value) ||
    !("width" in value) ||
    !("height" in value) ||
    typeof value.top !== "number" ||
    typeof value.left !== "number" ||
    typeof value.width !== "number" ||
    typeof value.height !== "number"
  ) {
    return null;
  }
  return {
    top: value.top,
    left: value.left,
    width: value.width,
    height: value.height,
  };
}

function parseStringList(value: object | null | undefined): string[] {
  if (!value || !Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === "string") out.push(item);
  }
  return out;
}

function parseAttributes(
  value: object | null | undefined,
): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    if (key in value && typeof Reflect.get(value, key) === "string") {
      const entry = Reflect.get(value, key);
      if (typeof entry === "string") out[key] = entry;
    }
  }
  return out;
}

function parseStyleString(styles: object, key: string): string {
  if (!(key in styles)) return "";
  const value = Reflect.get(styles, key);
  return typeof value === "string" ? value : "";
}

function parsePoint(value: object): PreviewPagePoint | undefined {
  if (!("point" in value)) return undefined;
  const point = value.point;
  if (
    typeof point !== "object" ||
    point === null ||
    !("x" in point) ||
    !("y" in point) ||
    typeof point.x !== "number" ||
    typeof point.y !== "number" ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y)
  ) {
    return undefined;
  }
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

function parseOptionalString(value: object, key: string): string | undefined {
  if (!(key in value)) return undefined;
  const entry = Reflect.get(value, key);
  return typeof entry === "string" ? entry : undefined;
}

function parseEnvironment(
  value: object,
): PreviewAnnotationContext["environment"] {
  if (!("environment" in value)) return undefined;
  const env = value.environment;
  if (typeof env !== "object" || env === null) return undefined;
  if (
    !("viewportWidth" in env) ||
    !("viewportHeight" in env) ||
    !("devicePixelRatio" in env) ||
    !("userAgent" in env) ||
    typeof env.viewportWidth !== "number" ||
    typeof env.viewportHeight !== "number" ||
    typeof env.devicePixelRatio !== "number" ||
    typeof env.userAgent !== "string"
  ) {
    return undefined;
  }
  return {
    viewportWidth: env.viewportWidth,
    viewportHeight: env.viewportHeight,
    devicePixelRatio: env.devicePixelRatio,
    userAgent: env.userAgent,
  };
}

export function parseAnnotationContext(
  value: object,
): PreviewAnnotationContext | null {
  if (
    !("tagName" in value) ||
    !("selector" in value) ||
    !("pageUrl" in value) ||
    !("pagePath" in value) ||
    !("outerHTML" in value) ||
    !("textContent" in value) ||
    !("id" in value) ||
    !("capturedAt" in value) ||
    !("boundingRect" in value) ||
    !("computedStyles" in value) ||
    typeof value.tagName !== "string" ||
    typeof value.selector !== "string" ||
    typeof value.pageUrl !== "string" ||
    typeof value.pagePath !== "string" ||
    typeof value.outerHTML !== "string" ||
    typeof value.textContent !== "string" ||
    typeof value.id !== "string" ||
    typeof value.capturedAt !== "number" ||
    typeof value.boundingRect !== "object" ||
    value.boundingRect === null ||
    typeof value.computedStyles !== "object" ||
    value.computedStyles === null
  ) {
    return null;
  }
  const boundingRect = parseRect(value.boundingRect);
  if (!boundingRect) return null;
  const styles = value.computedStyles;
  const classNames =
    "classNames" in value && Array.isArray(value.classNames)
      ? parseStringList(value.classNames)
      : [];
  const reactComponents =
    "reactComponents" in value && Array.isArray(value.reactComponents)
      ? parseStringList(value.reactComponents)
      : [];
  const attributes =
    "attributes" in value &&
    typeof value.attributes === "object" &&
    value.attributes !== null
      ? parseAttributes(value.attributes)
      : {};

  return {
    tagName: value.tagName,
    id: value.id,
    classNames,
    selector: value.selector,
    path: parseOptionalString(value, "path"),
    point: parsePoint(value),
    textContent: value.textContent,
    outerHTML: value.outerHTML,
    attributes,
    boundingRect,
    computedStyles: {
      color: parseStyleString(styles, "color"),
      backgroundColor: parseStyleString(styles, "backgroundColor"),
      fontSize: parseStyleString(styles, "fontSize"),
      fontWeight: parseStyleString(styles, "fontWeight"),
      fontFamily: parseStyleString(styles, "fontFamily"),
      display: parseStyleString(styles, "display"),
      position: parseStyleString(styles, "position"),
      margin: parseStyleString(styles, "margin"),
      padding: parseStyleString(styles, "padding"),
      borderRadius: parseStyleString(styles, "borderRadius"),
    },
    reactComponents,
    accessibility: parseOptionalString(value, "accessibility"),
    nearbyText: parseOptionalString(value, "nearbyText"),
    nearbyElements: parseOptionalString(value, "nearbyElements"),
    fullPath: parseOptionalString(value, "fullPath"),
    stylesSummary: parseOptionalString(value, "stylesSummary"),
    environment: parseEnvironment(value),
    pageUrl: value.pageUrl,
    pagePath: value.pagePath,
    pageTitle: parseOptionalString(value, "pageTitle"),
    capturedAt: value.capturedAt,
  };
}

function cleanClassName(cls: string): string {
  return cls.replace(/_+[a-zA-Z0-9]{5,}_*$/, "");
}

/** One-line identity of the annotated element, e.g. `<button.primary>`. */
export function elementChip(ctx: PreviewAnnotationContext): string {
  const first = ctx.classNames[0];
  const cleaned = first ? cleanClassName(first) || first : "";
  const cls = cleaned ? `.${cleaned}` : "";
  return `<${ctx.tagName}${cls}>`;
}

const PAGE_TITLE_LENGTH = 120;

/** Where an annotation points, stored on its chat row (comments drawer). */
export function annotationRef(
  ctx: PreviewAnnotationContext,
): PreviewAnnotation {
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

/** Compact chat-display line for an annotation submission. */
export function buildAnnotationDisplay(
  feedback: string,
  ctx: PreviewAnnotationContext,
): string {
  return buildDisplayText(feedback, annotationRef(ctx));
}

/** Rich agent prompt with element context for the session workflow. */
export function buildAnnotationPrompt(
  feedback: string,
  ctx: PreviewAnnotationContext,
): string {
  let description = `${feedback.trim()}\n\n---\n**Preview annotation**\n`;
  description += `- Page: \`${ctx.pagePath}\`\n`;
  description += `- Element: \`${elementChip(ctx)}\`\n`;
  description += `- Selector: \`${ctx.selector}\`\n`;
  if (ctx.id) {
    description += `- ID: \`${ctx.id}\`\n`;
  }
  if (ctx.classNames.length > 0) {
    description += `- Classes: \`${ctx.classNames.join(", ")}\`\n`;
  }
  if (ctx.reactComponents.length > 0) {
    description += `- React: \`${ctx.reactComponents.join(" → ")}\`\n`;
  }
  if (ctx.textContent) {
    description += `- Text: ${ctx.textContent}\n`;
  }
  if (ctx.accessibility) {
    description += `- Accessibility: ${ctx.accessibility}\n`;
  }
  if (ctx.fullPath) {
    description += `- Full path: \`${ctx.fullPath}\`\n`;
  }
  if (ctx.nearbyElements) {
    description += `- Nearby: ${ctx.nearbyElements}\n`;
  }
  if (ctx.nearbyText && ctx.nearbyText !== ctx.textContent) {
    description += `- Context text: ${ctx.nearbyText}\n`;
  }
  if (ctx.stylesSummary) {
    description += `- Styles: ${ctx.stylesSummary}\n`;
  } else {
    description += `- Styles: color=${ctx.computedStyles.color}; background=${ctx.computedStyles.backgroundColor}; font=${ctx.computedStyles.fontSize}/${ctx.computedStyles.fontWeight} ${ctx.computedStyles.fontFamily}; display=${ctx.computedStyles.display}; position=${ctx.computedStyles.position}\n`;
  }
  if (ctx.environment) {
    description += `- Environment: ${ctx.environment.viewportWidth}×${ctx.environment.viewportHeight} @${ctx.environment.devicePixelRatio}x\n`;
  }
  description += `\n\`\`\`html\n${ctx.outerHTML}\n\`\`\``;
  return description;
}
