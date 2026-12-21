import { z } from "zod";

const rectSchema = z.object({
  top: z.number(),
  left: z.number(),
  width: z.number(),
  height: z.number(),
});

export type PreviewRect = z.infer<typeof rectSchema>;

const pointSchema = z
  .object({ x: z.number().finite(), y: z.number().finite() })
  .transform(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));

const sourceSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive().optional(),
  column: z.number().int().positive().optional(),
  component: z.string().optional(),
  /** "jsx": where the element's JSX was written. "component": where the nearest component is defined (no JSX debug info). */
  kind: z.enum(["jsx", "component"]).catch("jsx"),
});

export type PreviewSourceLocation = z.infer<typeof sourceSchema>;

const previewAnnotationContextSchema = z.object({
  tagName: z.string(),
  id: z.string(),
  classNames: z.array(z.string()).catch([]),
  selector: z.string(),
  path: z.string().optional(),
  point: pointSchema.optional().catch(undefined),
  textContent: z.string(),
  selectedText: z.string().optional(),
  outerHTML: z.string(),
  attributes: z.record(z.string(), z.string()).catch({}),
  boundingRect: rectSchema,
  computedStyles: z.object({
    color: z.string().catch(""),
    backgroundColor: z.string().catch(""),
    fontSize: z.string().catch(""),
    fontWeight: z.string().catch(""),
    fontFamily: z.string().catch(""),
    display: z.string().catch(""),
    position: z.string().catch(""),
    margin: z.string().catch(""),
    padding: z.string().catch(""),
    borderRadius: z.string().catch(""),
  }),
  reactComponents: z.array(z.string()).catch([]),
  source: sourceSchema.optional().catch(undefined),
  accessibility: z.string().optional(),
  nearbyText: z.string().optional(),
  nearbyElements: z.string().optional(),
  fullPath: z.string().optional(),
  stylesSummary: z.string().optional(),
  environment: z
    .object({
      viewportWidth: z.number(),
      viewportHeight: z.number(),
      devicePixelRatio: z.number(),
      userAgent: z.string(),
    })
    .optional()
    .catch(undefined),
  pageUrl: z.string(),
  pagePath: z.string(),
  pageTitle: z.string().optional(),
  capturedAt: z.number(),
});

export type PreviewAnnotationContext = z.output<typeof previewAnnotationContextSchema>;

export function parseRect(value: object): PreviewRect | null {
  const parsed = rectSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseAnnotationContext(value: object): PreviewAnnotationContext | null {
  const parsed = previewAnnotationContextSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
