import { useRef, useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@eva/backend";
import { Button, DialogFooter, Spinner, Surface, Textarea } from "@vvedantb/ui";
import { IconUpload } from "@tabler/icons-react";
import {
  PRD_UPLOAD_EXTENSIONS,
  prdTitleFromContent,
  prdTitleFromFileName,
} from "@eva/shared/docAuthoring";
import { AppFilter } from "@/lib/components/AppFilter";
import { NewDocumentDialog } from "@/lib/components/docs/NewDocumentDialog";
import { useCreateDoc } from "@/lib/components/docs/useCreateDoc";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import { entityPathSegment } from "@/lib/numId";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";

type Mode =
  | { kind: "title" }
  | { kind: "upload"; pasted: string; busy: boolean };

function readFileContent(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read file content"));
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
}

/**
 * New document from the Documents sidebar: a title, or an uploaded or pasted
 * PRD, in the app picked in the dialog. Starts on the last picked app, else
 * the app filter's, else the first app, and opens the document once created.
 */
export function CreateDocumentDialog({
  onClose,
  onNavigate,
}: {
  onClose: () => void;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const repos = useQuery(api.githubRepos.list, {});
  const appFilter = useAppFilter(repos);
  const lastPicked = useLastPickedApp();
  const createDoc = useCreateDoc();
  const [mode, setMode] = useState<Mode>({ kind: "title" });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const app =
    repos?.find((repo) => repo._id === lastPicked.appId) ??
    appFilter.selected ??
    repos?.[0];
  if (app === undefined) return null;

  const create = async (title: string, content: string): Promise<boolean> => {
    const created = await createDoc({ repoId: app._id, title, content });
    const segment = created ? entityPathSegment(created) : null;
    if (!segment) return false;
    onClose();
    void navigate({
      to: toInternalRepoHref(
        `${repoBasePaths(app)[0]}/documents/${segment}/${DOC_VIEWER_DEFAULT_TAB}`,
      ),
      search: (prev) => prev,
    });
    if (onNavigate) onNavigate();
    mutationSuccess("Document created", "doc-create");
    return true;
  };

  const createFromPrd = async (title: string, content: string) => {
    if (mode.kind !== "upload") return;
    setMode({ ...mode, busy: true });
    if (!(await create(title, content))) setMode({ ...mode, busy: false });
  };

  const handleUploadSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const content = await readFileContent(file);
      await createFromPrd(prdTitleFromFileName(file.name), content);
    } catch (error) {
      console.error("PRD upload failed", error);
      mutationError(
        "Couldn't read that file. Pick a plain text file.",
        "doc-upload",
      );
    }
  };

  const busy = mode.kind === "upload" && mode.busy;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={PRD_UPLOAD_EXTENSIONS.join(",")}
        className="hidden"
        onChange={handleUploadSelect}
      />
      <NewDocumentDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        onCreate={(title) => create(title, "")}
        placeholder="e.g., User Authentication PRD"
        busy={busy}
        appPicker={
          (repos?.length ?? 0) > 1 ? (
            <AppFilter
              allowAll={false}
              value={app._id}
              onChange={lastPicked.remember}
              repos={repos ?? []}
              className="h-7"
            />
          ) : undefined
        }
        extra={
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-control border border-border bg-surface-secondary/40 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-surface-secondary/60 hover:text-foreground"
            onClick={() => setMode({ kind: "upload", pasted: "", busy: false })}
          >
            <IconUpload size={14} />
            Upload PRD instead
          </button>
        }
        alternate={
          mode.kind === "upload" ? (
            <div className="space-y-4">
              <Surface density="tight">
                <p className="text-sm font-medium">Upload a file</p>
                <p className="mb-3 text-sm text-muted-foreground">
                  Supported formats: .md, .txt
                </p>
                <Button
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={mode.busy}
                >
                  {mode.busy ? <Spinner size="sm" /> : <IconUpload size={14} />}
                  Click to upload
                </Button>
              </Surface>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Paste PRD content</label>
                <Textarea
                  value={mode.pasted}
                  onChange={(event) =>
                    setMode({ ...mode, pasted: event.target.value })
                  }
                  placeholder="Paste your PRD here..."
                  rows={8}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => setMode({ kind: "title" })}
                  disabled={mode.busy}
                >
                  Back
                </Button>
                <Button
                  onClick={() => {
                    const content = mode.pasted.trim();
                    if (content) {
                      void createFromPrd(prdTitleFromContent(content), content);
                    }
                  }}
                  disabled={mode.busy || mode.pasted.trim().length === 0}
                >
                  {mode.busy && <Spinner size="sm" />}
                  Upload from paste
                </Button>
              </DialogFooter>
            </div>
          ) : undefined
        }
      />
    </>
  );
}
