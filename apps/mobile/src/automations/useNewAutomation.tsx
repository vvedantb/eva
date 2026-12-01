import { api, type Id } from "@eva/backend";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { TextInput } from "react-native";

/**
 * The web hub's "New" (`NewAutomationButton`): a dialog that names a custom
 * automation (`automations.create`), then opens it. `open` shows the dialog;
 * render `dialog` once.
 */
export function useNewAutomation(repoId: Id<"githubRepos"> | undefined) {
  const router = useRouter();
  const create = useMutation(api.automations.create);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const close = () => {
    setOpen(false);
    setTitle("");
  };
  const submit = () => {
    const trimmed = title.trim();
    if (!repoId || !trimmed || creating) return;
    setCreating(true);
    create({ repoId, title: trimmed })
      .then((automationId) => {
        close();
        toast.success("Automation created", { id: "automation-create" });
        router.push({ pathname: "/automation/[automationId]", params: { automationId, repo: repoId, tab: "settings" } });
      })
      .catch(() => toast.error("Couldn't create automation", { id: "automation-create" }))
      .then(() => setCreating(false));
  };
  const dialog = (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (creating) return;
        if (!next) close();
      }}
    >
      <DialogContent onShow={() => field.current?.focus()}>
        <DialogHeader>
          <DialogTitle>New Automation</DialogTitle>
        </DialogHeader>
        <Input
          ref={field}
          accessibilityLabel="Title"
          placeholder="e.g., Update dependencies weekly"
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={submit}
          returnKeyType="done"
        />
        <DialogFooter>
          <Button variant="ghost" disabled={creating} onPress={close}>
            Cancel
          </Button>
          <Button disabled={creating || !title.trim()} loading={creating} onPress={submit}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { open: () => setOpen(true), dialog };
}
