import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  PREVIEW_WAKE_KINDS,
  previewWakeSearchSchema,
} from "@eva/shared/previewWake";
import { PreviewHandoff } from "@/previewAuth/PreviewHandoff";

export const Route = createFileRoute("/p/$kind/$id")({
  validateSearch: (search: Record<string, unknown>) =>
    previewWakeSearchSchema.parse(search),
  beforeLoad: ({ params }) => {
    if (!PREVIEW_WAKE_KINDS.some((kind) => kind === params.kind))
      throw notFound();
  },
  component: PreviewHandoff,
});
