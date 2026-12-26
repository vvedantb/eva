import { useState } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import {
  Textarea,
  Button,
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  SettingsSection,
  SettingsEmptyState,
  CenteredSpinner,
  Badge,
} from "@vvedantb/ui";
import { IconPencil, IconPlug } from "@tabler/icons-react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { RepoConnectionsSection } from "./_components/RepoConnectionsSection";

export function McpConfigClient() {
  const { repo, repoId } = useRepo();
  const updateMcpRootPrompt = useMutation(api.githubRepos.updateMcpRootPrompt);

  const connectors = useQuery(api.connectedAccounts.listRepoConnectors, {
    repoId,
  });
  const convex = useQuery(api.convexDeployments.forRepo, { repoId });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const prompt = repo.mcpRootPrompt ?? "";
  const repoMcpServers = repo.evaConfig?.mcpServers ?? [];

  const handleOpen = () => {
    setDraft(prompt);
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const trimmedPrompt = draft.trim() || undefined;
    try {
      await catchMutationError(
        updateMcpRootPrompt({
          repoId,
          mcpRootPrompt: trimmedPrompt,
        }),
        "Couldn't save root prompt",
        "mcp-root-prompt-save",
      );
      setOpen(false);
    } catch {
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  const isDirty = draft !== prompt;

  if (connectors === undefined || convex === undefined) {
    return (
      <SettingsPage title="MCP Config">
        <CenteredSpinner label="Loading MCP config" />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title="MCP Config">
      <SettingsSection
        title="Root prompt"
        action={
          <Dialog
            open={open}
            onOpenChange={(next) => {
              if (!saving) setOpen(next);
            }}
          >
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0"
                onClick={handleOpen}
              >
                <IconPencil size={14} />
                Edit
              </Button>
            </DialogTrigger>

            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Edit root prompt</DialogTitle>
                <DialogDescription>
                  Shared instructions injected into MCP context.
                </DialogDescription>
              </DialogHeader>

              <DialogBody>
                <Textarea
                  className="min-h-[280px] text-xs font-mono"
                  placeholder="Describe your repo's data topology, table relationships, or any context the MCP server should know..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </DialogBody>

              <DialogFooter>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleSave}
                  disabled={!isDirty || saving}
                >
                  {saving ? "Saving..." : "Save"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      >
        {prompt ? (
          <pre className="whitespace-pre-wrap max-sm:wrap-break-word rounded-control border border-border bg-surface-secondary/40 p-3 font-mono text-xs leading-relaxed text-foreground/80">
            {prompt}
          </pre>
        ) : (
          <p className="text-xs text-muted-foreground">
            No root prompt configured. Select Edit to add one.
          </p>
        )}
      </SettingsSection>

      <RepoConnectionsSection
        repoId={repoId}
        teamId={repo.teamId}
        connectors={connectors}
        convex={convex}
      />

      <SettingsSection
        title="Repo MCP servers (.eva/mcp.json)"
        bodyVariant="list"
      >
        {repoMcpServers.length > 0 ? (
          repoMcpServers.map((server) => (
            <div key={server.name} className="px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="text-sm font-medium max-sm:wrap-break-word">
                  {server.name}
                </p>
                <Badge variant="secondary" className="text-xs">
                  {server.kind}
                </Badge>
              </div>
              <p className="mt-1.5 font-mono text-xs break-all text-muted-foreground">
                {server.target}
              </p>
            </div>
          ))
        ) : (
          <SettingsEmptyState
            icon={IconPlug}
            title="No repo MCP servers"
            description="Add servers to .eva/mcp.json on the default branch to give agents more tools."
          />
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
