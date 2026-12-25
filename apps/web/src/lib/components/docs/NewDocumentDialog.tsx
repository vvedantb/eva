import { useState } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
} from "@vvedantb/ui";

export function NewDocumentDialog({
  open,
  onOpenChange,
  onCreate,
  placeholder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (title: string) => Promise<boolean>;
  placeholder: string;
}) {
  const [title, setTitle] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setIsCreating(true);
    const created = await onCreate(trimmed);
    setIsCreating(false);
    if (created) setTitle("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isCreating) return;
        onOpenChange(next);
        if (!next) setTitle("");
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Document</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
            <Input
              placeholder={placeholder}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              autoFocus
              onKeyDown={(event) => {
                if (event.key === "Enter" && title.trim()) {
                  void handleCreate();
                }
              }}
            />
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={isCreating}
                onClick={() => {
                  onOpenChange(false);
                  setTitle("");
                }}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreate}
                disabled={isCreating || !title.trim()}
              >
                {isCreating ? <Spinner size="sm" /> : "Create Document"}
              </Button>
            </DialogFooter>
          </div>
      </DialogContent>
    </Dialog>
  );
}
