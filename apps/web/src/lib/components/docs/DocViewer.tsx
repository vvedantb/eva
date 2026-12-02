import { lazy, Suspense } from "react";
import type { FunctionReturnType } from "convex/server";
import { type api } from "@eva/backend";
import type { DocViewerTab } from "@/lib/search-params";
import { useEntityDocumentTitle } from "@/lib/hooks/useDocumentTitle";
import { DocPrdViewer } from "./_components/DocPrdViewer";

// PR recaps pull in the diff viewer; plain documents never need it.
const DocRecapViewer = lazy(() =>
  import("./_components/DocRecapViewer").then((m) => ({
    default: m.DocRecapViewer,
  })),
);

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;

export function DocViewer({
  doc,
  activeTab,
}: {
  doc: Doc;
  activeTab: DocViewerTab;
}) {
  useEntityDocumentTitle(doc.title);

  if (doc.kind === "pr-recap") {
    return (
      <Suspense fallback={null}>
        <DocRecapViewer key={doc._id} doc={doc} activeTab={activeTab} />
      </Suspense>
    );
  }

  return <DocPrdViewer key={doc._id} doc={doc} activeTab={activeTab} />;
}
