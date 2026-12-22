import { api, type Id } from "@eva/backend";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { TextInput } from "react-native";
import { RepoPicker, rememberRepo, useLastRepoId } from "@/ui/RepoPicker";

/**
 * The New Automation dialog. With `fixedRepoId` it creates in that app;
 * without, it shows an app picker that opens on the last picked app.
 */
export function useNewAutomation(fixedRepoId?: Id<"githubRepos">) {
  const router = useRouter();
  const repos = useQuery(api.githubRepos.list, fixedRepoId === undefined ? {} : "skip");
  const lastRepoId = useLastRepoId();
  const picked = repos?.find((repo) => repo._id === lastRepoId) ?? repos?.[0];
  const repoId = fixedRepoId ?? picked?._id;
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
        {fixedRepoId === undefined && repos !== undefined && picked ? (
          <RepoPicker repos={repos} value={picked} onChange={rememberRepo} />
        ) : null}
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
