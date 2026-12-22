import { useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spinner,
  Surface,
  Textarea,
} from "@vvedantb/ui";
import { IconUpload } from "@tabler/icons-react";
import {
  PRD_UPLOAD_EXTENSIONS,
  prdTitleFromContent,
  prdTitleFromFileName,
} from "@eva/shared/docAuthoring";
import { CreatePopover } from "@/lib/components/CreatePopover";
import { useCreateDoc } from "@/lib/components/docs/useCreateDoc";
import { repoBasePaths } from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { entityPathSegment } from "@/lib/numId";
import { DOC_VIEWER_DEFAULT_TAB } from "@/lib/search-params";
import { mutationError, mutationSuccess } from "@/lib/utils/mutationToast";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

function useCreateDocAndOpen(onNavigate?: () => void) {
  const navigate = useNavigate();
  const createDoc = useCreateDoc();
  return async (app: RepoWithLogo, title: string, content: string) => {
    const created = await createDoc({ repoId: app._id, title, content });
    const segment = created ? entityPathSegment(created) : null;
    if (!segment) return false;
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
}

/**
 * New document from a title and app; opens the document once created.
 * "Upload PRD…" swaps the popover for a dialog with file upload and paste.
 */
export function NewDocumentPopover({
  children,
  onNavigate,
}: {
  children: ReactNode;
  onNavigate?: () => void;
}) {
  const createAndOpen = useCreateDocAndOpen(onNavigate);
  const [uploadApp, setUploadApp] = useState<RepoWithLogo | null>(null);
  return (
    <>
      <CreatePopover
        placeholder="e.g., User Authentication PRD"
        onCreate={(title, app) => createAndOpen(app, title, "")}
        footer={(app, close) => (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => {
              close();
              setUploadApp(app);
            }}
          >
            <IconUpload size={12} />
            Upload PRD…
          </Button>
        )}
      >
        {children}
      </CreatePopover>
      {uploadApp ? (
        <UploadPrdDialog
          app={uploadApp}
          onClose={() => setUploadApp(null)}
          createAndOpen={createAndOpen}
        />
      ) : null}
    </>
  );
}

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

function UploadPrdDialog({
  app,
  onClose,
  createAndOpen,
}: {
  app: RepoWithLogo;
  onClose: () => void;
  createAndOpen: ReturnType<typeof useCreateDocAndOpen>;
}) {
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const createFromPrd = async (title: string, content: string) => {
    setBusy(true);
    if (await createAndOpen(app, title, content)) onClose();
    else setBusy(false);
  };

  const handleUploadSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let content: string;
    try {
      content = await readFileContent(file);
    } catch (error) {
      console.error("PRD upload failed", error);
      mutationError(
        "Couldn't read that file. Pick a plain text file.",
        "doc-upload",
      );
      return;
    }
    await createFromPrd(prdTitleFromFileName(file.name), content);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload PRD</DialogTitle>
        </DialogHeader>
        <input
          ref={fileInputRef}
          type="file"
          accept={PRD_UPLOAD_EXTENSIONS.join(",")}
          className="hidden"
          onChange={handleUploadSelect}
        />
        <div className="space-y-4">
          <Surface density="tight">
            <p className="text-sm font-medium">Upload a file</p>
            <p className="mb-3 text-sm text-muted-foreground">
              Supported formats: .md, .txt
            </p>
            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              {busy ? <Spinner size="sm" /> : <IconUpload size={14} />}
              Click to upload
            </Button>
          </Surface>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Paste PRD content</label>
            <Textarea
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              placeholder="Paste your PRD here..."
              rows={8}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const content = pasted.trim();
                if (content) void createFromPrd(prdTitleFromContent(content), content);
              }}
              disabled={busy || pasted.trim().length === 0}
            >
              {busy && <Spinner size="sm" />}
              Upload from paste
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
