import { useState, type ReactNode } from "react";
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
  busy = false,
  extra,
  alternate,
  appPicker,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (title: string) => Promise<boolean>;
  placeholder: string;
  busy?: boolean;
  extra?: ReactNode;
  alternate?: ReactNode;
  appPicker?: ReactNode;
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
        if (busy || isCreating) return;
        onOpenChange(next);
        if (!next) setTitle("");
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Document</DialogTitle>
        </DialogHeader>
        {alternate ?? (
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
            {extra}
            <DialogFooter>
              {appPicker ? <div className="mr-auto">{appPicker}</div> : null}
              <Button
                variant="ghost"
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
        )}
      </DialogContent>
    </Dialog>
  );
}
