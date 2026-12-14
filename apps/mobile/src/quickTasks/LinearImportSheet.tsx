import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { linearImportedMessage, linearImportLabel, linearIssueTask, parseLinearIdentifiers } from "@eva/shared/linearImport";
import { IconAlertCircle } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useAction, useMutation } from "convex/react";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { useScheme } from "@/ui/theme";

/**
 * The web "Import from Linear" (`ImportLinearModal`) as a sheet: paste Linear
 * issue URLs or identifiers, one per line; it lists the issues it found,
 * fetches them (`linearActions.fetchIssues`) and makes a quick task of each
 * (`agentTasks.createQuickTasksBatch`), with the web's copy and errors.
 */
export function LinearImportSheet({
  open,
  onOpenChange,
  repoId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repoId: Id<"githubRepos">;
}) {
  const theme = EVA_THEME[useScheme()];
  const fetchIssues = useAction(api.linearActions.fetchIssues);
  const createQuickTasksBatch = useMutation(api.agentTasks.createQuickTasksBatch);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const identifiers = parseLinearIdentifiers(input);

  const close = (next: boolean) => {
    if (loading) return;
    if (!next) setError(null);
    onOpenChange(next);
  };

  const submit = async () => {
    if (identifiers.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const issues = await fetchIssues({ repoId, identifiers });
      if (issues.length === 0) {
        setError("No issues found. Check that the identifiers are correct and you have access to them.");
        setLoading(false);
        return;
      }
      await createQuickTasksBatch({ repoId, tasks: issues.map(linearIssueTask) });
      toast.success(linearImportedMessage(issues.length), { id: "linear-import" });
      setInput("");
      setLoading(false);
      onOpenChange(false);
    } catch (cause) {
      toast.error("Couldn't import from Linear", { id: "linear-import" });
      setError(cause instanceof Error ? cause.message : String(cause));
      setLoading(false);
    }
  };

  return (
    <FooterSheet open={open} onOpenChange={close} title="Import from Linear">
      <View className="gap-3 px-2 pt-1">
        <TextInput
          accessibilityLabel="Linear URLs or identifiers"
          placeholder={"Paste Linear URLs or identifiers (one per line)\nExample:\nhttps://linear.app/team/issue/TEAM-123/...\nTEAM-456"}
          placeholderTextColor={theme.mutedForeground}
          value={input}
          onChangeText={setInput}
          multiline
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          textAlignVertical="top"
          className="font-instrument-sans min-h-32 rounded-xl px-3 py-2 text-base"
          style={{ color: theme.foreground, borderWidth: 1, borderColor: theme.border }}
        />
        {identifiers.length > 0 ? (
          <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
            {identifiers.length} issue{identifiers.length === 1 ? "" : "s"} detected: {identifiers.join(", ")}
          </Text>
        ) : null}
        {error ? (
          <View
            className="flex-row items-start gap-2 rounded-xl p-3"
            style={{ borderWidth: 1, borderColor: theme.destructive, backgroundColor: withAlpha(theme.destructive, 0.1) }}
          >
            <IconAlertCircle size={16} color={theme.destructive} />
            <Text className="font-instrument-sans min-w-0 flex-1 text-sm" style={{ color: theme.destructive }}>
              {error}
            </Text>
          </View>
        ) : null}
        <Button onPress={() => void submit()} disabled={loading || identifiers.length === 0} loading={loading}>
          {linearImportLabel(identifiers.length)}
        </Button>
      </View>
    </FooterSheet>
  );
}
